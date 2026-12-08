'use strict'
/**
 * 订单相关云函数（用户端为主，骑手 / 管理员的查询也会走这里）
 *
 * ★ 本文件的重点（答辩核心）：
 *   1. 下单时后端重新计算「取件点 → 收货点」距离，超过平台最大配送里程直接拒绝；
 *   2. 计价全部在后端算，前端只展示 estimate 的结果，不参与最终金额；
 *   3. 前端传来的坐标只作为“输入参数”，距离、金额一律后端重算。
 */
const {
  run, ApiError, authUser, getConfig, calcFee, genOrderNo, genCode,
  now, toTs, money, roundKm, distanceKm, isValidCoord
} = require('paotui-common')

const db = uniCloud.database()
const _ = db.command

const STATUS = {
  PENDING_PAY: 'pending_pay', // 待支付（模拟）
  PENDING: 'pending',         // 待接单（已支付，进入抢单池）
  ACCEPTED: 'accepted',       // 已接单 / 配送中
  PICKED: 'picked',           // 已取件
  COMPLETED: 'completed',     // 已送达（完成）
  CANCELLED: 'cancelled'      // 已取消
}

/** 地址字段规范化：只保留后端需要的，坐标必须合法 */
function normalizePlace(p, label) {
  if (!p || !isValidCoord(p)) throw new ApiError(`请选择${label}`)
  return {
    name: String(p.name || '').slice(0, 40) || label,
    address: String(p.address || p.name || '').slice(0, 120),
    lat: Number(p.lat),
    lng: Number(p.lng)
  }
}

/**
 * 校验取送距离 + 计算价格（下单与预估共用）
 * distance 一定是「取件点 → 收货点」的距离，用于计费
 */
async function validateAndPrice(pickup, delivery, urgent) {
  const config = await getConfig()
  const distance = roundKm(distanceKm(pickup.lat, pickup.lng, delivery.lat, delivery.lng))
  if (distance <= 0) throw new ApiError('取件地址与收货地址不能相同')
  if (distance > Number(config.maxDistance)) {
    throw new ApiError(
      `配送距离 ${distance} km，超过平台最大配送里程 ${config.maxDistance} km，请重新选择地址`,
      4001 // DISTANCE_EXCEED：前端可特别处理
    )
  }
  const fee = calcFee(distance, config, !!urgent)
  return { distance, fee, config }
}

/** 预估价格（下单页展示用，最终以后端 create 结果为准） */
async function estimate(event) {
  const pickup = normalizePlace(event.pickup, '取件地址')
  const delivery = normalizePlace(event.delivery, '收货地址')
  const { distance, fee } = await validateAndPrice(pickup, delivery, event.urgent)
  return { distance, fee }
}

/** 创建订单：后端全量校验 */
async function create(event) {
  const user = await authUser(event)
  const type = event.type === 'buy' ? 'buy' : 'send'
  const pickup = normalizePlace(event.pickup, '取件地址')
  const delivery = normalizePlace(event.delivery, '收货地址')

  // ★ 距离校验在后端完成：超过最大配送里程直接禁止下单
  const { distance, fee } = await validateAndPrice(pickup, delivery, event.urgent)

  const order = {
    orderNo: genOrderNo(),
    userId: user._id,
    userPhone: user.phone,
    userName: user.nickname,
    type,                                  // send=帮我送 / buy=帮我买
    pickup,
    delivery,
    distance,                              // 取送距离（计费用）
    itemType: String(event.itemType || '其他').slice(0, 20),
    goodsDesc: String(event.goodsDesc || '').slice(0, 200), // 帮我买：要买什么
    remark: String(event.remark || '').slice(0, 200),
    urgent: !!event.urgent,
    fee,
    status: STATUS.PENDING_PAY,
    riderId: '',
    riderName: '',
    riderPhone: '',
    pickupCode: genCode(),                 // 取件码（骑手核对物品）
    deliveryCode: genCode(),               // 送达码（用户告知骑手，骑手输入完成订单）
    track: [],                             // 骑手轨迹点
    complained: false,
    review: null,
    cancelledBy: '',
    cancelReason: '',
    createdAt: now(),
    paidAt: 0,
    acceptedAt: 0,
    pickedAt: 0,
    deliveredAt: 0,
    cancelledAt: 0
  }
  const res = await db.collection('orders').add(order)
  order._id = res.id
  return order
}

/** 模拟支付：点一下就把订单标记为已支付，进入待接单 */
async function pay(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  if (order.userId !== user._id) throw new ApiError('无权操作该订单', 403)
  if (order.status !== STATUS.PENDING_PAY) throw new ApiError('订单状态已变化，请刷新')

  // 模拟余额支付：余额不足也允许支付成功，余额置 0（原型不拦截，真实场景应在此处拦截）
  const balance = money(user.balance)
  const total = money(order.fee.total)
  await db.collection('orders').doc(order._id).update({
    status: STATUS.PENDING,
    paidAt: now(),
    payType: 'mock'
  })
  await db.collection('users').doc(user._id).update({
    balance: money(Math.max(0, balance - total))
  })
  return { orderId: order._id, status: STATUS.PENDING }
}

/** 订单列表（用户端按分类筛选） */
async function list(event) {
  const user = await authUser(event)
  const tab = event.tab || 'all'
  const where = { userId: user._id }

  if (tab === 'pending') where.status = _.in([STATUS.PENDING_PAY, STATUS.PENDING])
  else if (tab === 'delivering') where.status = _.in([STATUS.ACCEPTED, STATUS.PICKED])
  else if (tab === 'completed') where.status = STATUS.COMPLETED
  else if (tab === 'cancelled') where.status = STATUS.CANCELLED
  else if (tab === 'complaint') where.complained = true

  const res = await db.collection('orders').where(where)
    .orderBy('createdAt', 'desc').limit(100).get()

  // 骑手实时位置：配送中的订单返回给前端画轨迹（模拟实时位置）
  const orders = await decorateRider(res.data)
  return { list: orders, counts: await counts(user._id) }
}

/** 各分类数量角标 */
async function counts(userId) {
  const q = (cond) => db.collection('orders').where(Object.assign({ userId }, cond)).count()
  const [p, d, c, x, cp] = await Promise.all([
    q({ status: _.in([STATUS.PENDING_PAY, STATUS.PENDING]) }),
    q({ status: _.in([STATUS.ACCEPTED, STATUS.PICKED]) }),
    q({ status: STATUS.COMPLETED }),
    q({ status: STATUS.CANCELLED }),
    q({ complained: true })
  ])
  return {
    pending: p.total, delivering: d.total, completed: c.total,
    cancelled: x.total, complaint: cp.total
  }
}

/** 批量补充骑手实时经纬度（用于详情页地图展示） */
async function decorateRider(orders) {
  const ids = [...new Set(orders.map((o) => o.riderId).filter(Boolean))]
  if (!ids.length) return orders
  const rRes = await db.collection('riders').where({ _id: _.in(ids) }).get()
  const map = {}
  rRes.data.forEach((r) => { map[r._id] = r })
  return orders.map((o) => {
    const r = map[o.riderId]
    if (!r) return o
    return Object.assign({}, o, {
      riderLat: r.lat,
      riderLng: r.lng,
      riderLocationAt: r.locationUpdatedAt || 0
    })
  })
}

async function getOrderOrThrow(orderId) {
  if (!orderId) throw new ApiError('缺少订单号')
  const res = await db.collection('orders').doc(orderId).get()
  const order = res.data && res.data[0]
  if (!order) throw new ApiError('订单不存在')
  return order
}

/** 订单详情：用户本人 / 接单骑手 / 管理员可看 */
async function detail(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)

  let allowed = order.userId === user._id || user.isAdmin
  if (!allowed) {
    const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
    const rider = riderRes.data && riderRes.data[0]
    allowed = !!(rider && order.riderId === rider._id)
  }
  if (!allowed) throw new ApiError('无权查看该订单', 403)

  const decorate = await decorateRider([order])
  let rider = null
  if (order.riderId) {
    const rRes = await db.collection('riders').doc(order.riderId).get()
    const r = rRes.data && rRes.data[0]
    if (r) rider = { _id: r._id, name: r.name, phone: r.phone, rating: r.rating || 5, lat: r.lat, lng: r.lng }
  }
  return { order: decorate[0], rider }
}

/** 用户取消订单：只有未接单的订单可以自助取消 */
async function cancel(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  if (order.userId !== user._id) throw new ApiError('无权操作该订单', 403)
  if (![STATUS.PENDING_PAY, STATUS.PENDING].includes(order.status)) {
    throw new ApiError('骑手已接单，请联系客服或管理员取消')
  }
  await db.collection('orders').doc(order._id).update({
    status: STATUS.CANCELLED,
    cancelledAt: now(),
    cancelledBy: 'user',
    cancelReason: String(event.reason || '用户主动取消').slice(0, 100)
  })
  return { orderId: order._id, status: STATUS.CANCELLED }
}

/** 评价：仅已完成订单，且只能评一次 */
async function review(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  if (order.userId !== user._id) throw new ApiError('无权操作该订单', 403)
  if (order.status !== STATUS.COMPLETED) throw new ApiError('订单完成后才能评价')
  if (order.review) throw new ApiError('该订单已评价')

  const stars = Math.min(5, Math.max(1, Number(event.stars) || 5))
  const content = String(event.content || '').slice(0, 200)
  await db.collection('orders').doc(order._id).update({
    review: { stars, content, at: now() }
  })

  // 更新骑手评分（简单平均）
  if (order.riderId) {
    const rRes = await db.collection('riders').doc(order.riderId).get()
    const r = rRes.data && rRes.data[0]
    if (r) {
      const count = Number(r.reviewCount || 0)
      const avg = ((Number(r.rating || 5) * count) + stars) / (count + 1)
      await db.collection('riders').doc(order.riderId).update({
        rating: Math.round(avg * 10) / 10,
        reviewCount: count + 1
      })
    }
  }
  return { ok: true }
}

/** 模拟聊天：拉取某个订单的对话 */
async function messages(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
  const myRider = riderRes.data && riderRes.data[0]
  const isRider = myRider && order.riderId === myRider._id
  if (order.userId !== user._id && !isRider) throw new ApiError('无权查看该会话', 403)

  const res = await db.collection('messages').where({ orderId: order._id })
    .orderBy('createdAt', 'asc').limit(100).get()
  return { list: res.data, role: isRider ? 'rider' : 'user' }
}

/** 模拟聊天：发送消息 */
async function sendMessage(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
  const myRider = riderRes.data && riderRes.data[0]
  const isRider = myRider && order.riderId === myRider._id
  if (order.userId !== user._id && !isRider) throw new ApiError('无权发送消息', 403)

  const content = String(event.content || '').trim().slice(0, 200)
  if (!content) throw new ApiError('消息内容不能为空')

  const doc = {
    orderId: order._id,
    from: isRider ? 'rider' : 'user',
    fromName: isRider ? (myRider.name || '骑手') : (user.nickname || '用户'),
    content,
    createdAt: now()
  }
  const res = await db.collection('messages').add(doc)
  doc._id = res.id
  return doc
}

/**
 * 地点搜索（地图选点页使用）
 * 配置了高德 Web 服务 key 就调高德，否则用内置演示地点库做模糊匹配
 */
const DEMO_PLACES = [
  { name: '国贸地铁站', address: '北京市朝阳区建国门外大街1号', lat: 39.9087, lng: 116.4610 },
  { name: '三里屯太古里', address: '北京市朝阳区三里屯路19号', lat: 39.9335, lng: 116.4551 },
  { name: '朝阳公园南门', address: '北京市朝阳区农展南路1号', lat: 39.9430, lng: 116.4785 },
  { name: '望京SOHO', address: '北京市朝阳区望京街10号', lat: 39.9962, lng: 116.4708 },
  { name: '亮马桥地铁站', address: '北京市朝阳区东三环北路', lat: 39.9496, lng: 116.4637 },
  { name: '双井富力城', address: '北京市朝阳区广渠路36号', lat: 39.8944, lng: 116.4635 },
  { name: '天安门广场', address: '北京市东城区长安街', lat: 39.9087, lng: 116.3975 },
  { name: '北京南站', address: '北京市丰台区永外大街12号', lat: 39.8650, lng: 116.3786 },
  { name: '中关村软件园', address: '北京市海淀区东北旺西路8号', lat: 39.9761, lng: 116.2987 },
  { name: '五道口购物中心', address: '北京市海淀区成府路28号', lat: 39.9925, lng: 116.3374 }
]

async function searchPlace(event) {
  const keyword = String(event.keyword || '').trim()
  const config = await getConfig()

  if (config.amapKey) {
    try {
      const res = await uniCloud.httpclient.request('https://restapi.amap.com/v3/place/text', {
        method: 'GET',
        data: { key: config.amapKey, keywords: keyword, city: config.city || '北京', offset: 20, page: 1 },
        dataType: 'json',
        timeout: 6000
      })
      const pois = (res.data && res.data.pois) || []
      return {
        source: 'amap',
        list: pois.map((p) => ({
          name: p.name,
          address: p.address || p.pname + p.cityname + p.adname,
          lat: Number((p.location || '0,0').split(',')[1]),
          lng: Number((p.location || '0,0').split(',')[0])
        })).filter((p) => isValidCoord(p))
      }
    } catch (e) {
      console.warn('高德接口调用失败，降级到演示地点库', e.message)
    }
  }

  const list = DEMO_PLACES.filter(
    (p) => !keyword || p.name.includes(keyword) || p.address.includes(keyword)
  )
  return { source: 'demo', list }
}

/** 演示地点（选点页默认展示） */
async function demoPlaces() {
  return { list: DEMO_PLACES }
}

/**
 * 逆地理编码：把定位坐标转成省市区名（首页显示"当前所在位置"用）
 * 走云函数调高德，Key 不下发到客户端；未配 Key 或调用失败返回 source:'none'，前端自行兜底
 */
async function regeo(event) {
  const lat = Number(event.lat)
  const lng = Number(event.lng)
  if (!isValidCoord({ lat, lng })) throw new ApiError('坐标不合法')
  const config = await getConfig()
  if (config.amapKey) {
    try {
      const res = await uniCloud.httpclient.request('https://restapi.amap.com/v3/geocode/regeo', {
        method: 'GET',
        data: { key: config.amapKey, location: `${lng},${lat}`, extensions: 'base' },
        dataType: 'json',
        timeout: 6000
      })
      const comp = res.data && res.data.regeocode && res.data.regeocode.addressComponent
      if (comp && comp.province) {
        // 直辖市（北京/上海/天津/重庆）的 city 字段是空数组
        const city = Array.isArray(comp.city) || !comp.city ? '' : comp.city
        return { source: 'amap', province: comp.province, city, district: comp.district || '' }
      }
    } catch (e) {
      console.warn('高德逆地理失败，前端自行兜底', e.message)
    }
  }
  return { source: 'none' }
}

/** 提交投诉工单（图片仅存本地临时路径/云存储 fileID，原型不校验内容） */
async function createComplaint(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  if (order.userId !== user._id) throw new ApiError('无权投诉该订单', 403)

  const content = String(event.content || '').trim()
  if (content.length < 5) throw new ApiError('请至少填写 5 个字的投诉说明')

  const doc = {
    orderId: order._id,
    orderNo: order.orderNo,
    userId: user._id,
    userPhone: user.phone,
    riderId: order.riderId || '',
    riderName: order.riderName || '',
    type: String(event.type || '服务态度').slice(0, 20),
    content: content.slice(0, 300),
    images: Array.isArray(event.images) ? event.images.slice(0, 6) : [],
    status: 'pending',   // pending 待处理 / done 已处理
    reply: '',
    createdAt: now(),
    handledAt: 0
  }
  const res = await db.collection('complaints').add(doc)
  doc._id = res.id

  // 订单打上「有投诉」标记，用户端订单中心的「投诉订单」分类直接筛这个字段
  await db.collection('orders').doc(order._id).update({ complained: true })
  return doc
}

/** 我的投诉列表 */
async function myComplaints(event) {
  const user = await authUser(event)
  const res = await db.collection('complaints').where({ userId: user._id })
    .orderBy('createdAt', 'desc').limit(50).get()
  return { list: res.data }
}

/* ============================================================
 * 双向通话（用户 ↔ 骑手）
 *
 * 设计要点（答辩可讲）：
 *  1. 号码不落前端：对方身份与号码全部由后端按订单解析，客户端只拿到脱敏号；
 *  2. 权限在后端：只有「下单用户」或「本单接单骑手」能发起/接听，其他 token 一律 403；
 *  3. 状态在云端：call_logs 一条记录驱动两端界面（ringing → connected → ended），
 *     不依赖真实 IM / 推送，符合「通知只用页面弹窗」的约束；
 *  4. 默认演示通话：不真拨号，避免误拨测试用的虚拟手机号；管理员在后台打开
 *     realCallEnabled 并填写真实号码后，才允许前端调用 uni.makePhoneCall。
 * ============================================================ */

const CALL_TIMEOUT = 60 * 1000 // 60 秒无人接听视为未接

/** 手机号脱敏：13800000001 → 138****0001 */
function maskPhone(p) {
  const s = String(p || '')
  return /^\d{11}$/.test(s) ? s.slice(0, 3) + '****' + s.slice(-4) : (s || '—')
}

/**
 * 校验当前用户是否有权使用该订单的通话（下单用户 或 本单接单骑手）
 * 注意：orders.riderId 存的是 riders._id，不是 users._id
 */
async function assertCallMember(user, order) {
  if (!order.riderId) throw new ApiError('订单尚未分配骑手，暂不能通话')
  const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
  const myRider = riderRes.data && riderRes.data[0]
  const isRider = !!myRider && order.riderId === myRider._id
  if (order.userId !== user._id && !isRider) throw new ApiError('无权使用该订单的通话', 403)
  return { myRider, isRider }
}

/** 解析通话双方，统一用 users._id 作为身份主键；不下发完整手机号 */
async function resolveCallParty(user, order) {
  const { myRider, isRider } = await assertCallMember(user, order)
  const docGet = async (col, id) => {
    const res = await db.collection(col).doc(id).get()
    return res.data && res.data[0]
  }
  // 拨号优先级：用户自定义的联系电话（须合法手机号）> 登录手机号
  const effPhone = (doc) => {
    const custom = doc && /^1[3-9]\d{9}$/.test(String(doc.callPhone || ''))
    return custom ? String(doc.callPhone) : String((doc && doc.phone) || '')
  }

  let me, peer
  if (isRider) {
    const u = await docGet('users', order.userId)
    if (!u) throw new ApiError('下单用户不存在')
    me = { id: user._id, role: 'rider', name: myRider.name || '骑手', phone: effPhone(user) }
    peer = { id: u._id, role: 'user', name: u.nickname || '用户', phone: effPhone(u) }
  } else {
    const r = await docGet('riders', order.riderId)
    if (!r) throw new ApiError('骑手资料不存在')
    const ru = await docGet('users', r.userId)
    me = { id: user._id, role: 'user', name: user.nickname || '用户', phone: effPhone(user) }
    peer = { id: r.userId, role: 'rider', name: r.name || '骑手', phone: effPhone(ru) || String(r.phone || '') }
  }
  me.phoneMasked = maskPhone(me.phone)
  peer.phoneMasked = maskPhone(peer.phone)
  // 完整手机号是否下发由调用方决定（config.realCallEnabled 开启时才允许）
  return { me, peer, myRole: isRider ? 'rider' : 'user' }
}

/** 本单进行中的通话（ringing / connected） */
async function findActiveCall(orderId) {
  const res = await db.collection('call_logs').where({
    orderId,
    status: _.in(['ringing', 'connected'])
  }).orderBy('createdAt', 'desc').limit(1).get()
  return res.data && res.data[0]
}

/** 惰性清理超时未接来电，不依赖定时任务 */
async function sweepRinging(orderId) {
  const active = await findActiveCall(orderId)
  if (active && active.status === 'ringing' && now() - toTs(active.createdAt) > CALL_TIMEOUT) {
    await db.collection('call_logs').doc(active._id).update({
      status: 'missed', endedAt: now(), duration: 0
    })
    return null
  }
  return active
}

async function getCallOrThrow(callId) {
  if (!callId) throw new ApiError('缺少通话记录 ID')
  const res = await db.collection('call_logs').doc(callId).get()
  const call = res.data && res.data[0]
  if (!call) throw new ApiError('通话记录不存在')
  return call
}

/**
 * 通话状态：一次返回「来电 / 进行中 / 历史 / 双方资料 / 平台开关」
 * light=true 时只返回状态（轮询用），跳过联系人解析和历史查询，省数据库读操作
 */
async function callState(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  const config = await getConfig()
  const active = await sweepRinging(order._id)
  const meId = user._id

  const base = {
    incoming: active && active.status === 'ringing' && active.calleeId === meId ? active : null,
    active: active && (active.callerId === meId || active.calleeId === meId) ? active : null,
    serverNow: now(),
    callTimeout: CALL_TIMEOUT,
    realCallEnabled: !!config.realCallEnabled,
    realCallPhone: config.realCallPhone ? String(config.realCallPhone) : ''
  }

  if (event.light) {
    await assertCallMember(user, order) // 轻量模式也必须在后端校验身份
    return base
  }

  const { me, peer, myRole } = await resolveCallParty(user, order)
  const hisRes = await db.collection('call_logs').where({
    orderId: order._id,
    status: _.in(['ended', 'missed', 'rejected'])
  }).orderBy('createdAt', 'desc').limit(20).get()

  // 真实通话模式：把对方的完整手机号下发给本单成员（权限已在上面校验）
  if (config.realCallEnabled) peer.realPhone = String(peer.phone || '')
  delete me.phone
  delete peer.phone

  return Object.assign(base, {
    me, peer, myRole,
    orderNo: order.orderNo,
    orderStatus: order.status,
    history: hisRes.data || []
  })
}

/** 发起通话：同一订单只允许一个进行中的通话 */
async function startCall(event) {
  const user = await authUser(event)
  const order = await getOrderOrThrow(event.orderId)
  const { me, peer } = await resolveCallParty(user, order)
  if (await sweepRinging(order._id)) throw new ApiError('该订单已有进行中的通话，请先结束')

  const mode = event.mode === 'real' ? 'real' : 'demo'
  const config = await getConfig()
  if (mode === 'real' && !config.realCallEnabled) {
    throw new ApiError('真实电话未开启，请在管理后台「平台配置」开启真实通话')
  }

  const t = now()
  // real：调系统拨号盘拨对方手机号，直接视为接通（connectedAt=拨出时刻，时长为参考值）
  // demo：云端状态机驱动两端界面
  const doc = {
    orderId: order._id,
    orderNo: order.orderNo,
    callerRole: me.role, callerId: me.id, callerName: me.name,
    calleeRole: peer.role, calleeId: peer.id, calleeName: peer.name,
    status: mode === 'real' ? 'connected' : 'ringing',
    mode,
    createdAt: t, connectedAt: mode === 'real' ? t : 0, endedAt: 0, duration: 0
  }
  const res = await db.collection('call_logs').add(doc)
  doc._id = res.id
  // 下发本次要拨的号码：优先统一转接号（后台可配），否则拨对方注册手机号
  if (mode === 'real') {
    doc.peerPhone = String(config.realCallPhone || peer.phone || '')
  }
  return doc
}

/** 接听：只有被叫方能接，接通时间由后端记录（前端无法伪造计费时长） */
async function answerCall(event) {
  const user = await authUser(event)
  const call = await getCallOrThrow(event.callId)
  if (call.calleeId !== user._id) throw new ApiError('只有被叫方能接听', 403)
  if (call.status !== 'ringing') throw new ApiError('该通话已结束')
  const t = now()
  await db.collection('call_logs').doc(call._id).update({ status: 'connected', connectedAt: t })
  return { connectedAt: t }
}

/** 挂断 / 拒接：时长一律用后端 connectedAt 计算 */
async function endCall(event) {
  const user = await authUser(event)
  const call = await getCallOrThrow(event.callId)
  if (call.callerId !== user._id && call.calleeId !== user._id) {
    throw new ApiError('无权结束该通话', 403)
  }
  if (['ended', 'missed', 'rejected'].includes(call.status)) {
    return { duration: call.duration || 0, status: call.status }
  }

  const t = now()
  const duration = call.connectedAt
    ? Math.max(0, Math.round((t - toTs(call.connectedAt)) / 1000))
    : 0
  const status = call.status === 'connected'
    ? 'ended'
    : (event.reject ? 'rejected' : 'missed')
  await db.collection('call_logs').doc(call._id).update({ status, endedAt: t, duration })
  return { duration, status }
}

exports.main = run(async (event) => {
  switch (event.action) {
    case 'estimate': return estimate(event)
    case 'create': return create(event)
    case 'pay': return pay(event)
    case 'list': return list(event)
    case 'detail': return detail(event)
    case 'cancel': return cancel(event)
    case 'review': return review(event)
    case 'messages': return messages(event)
    case 'sendMessage': return sendMessage(event)
    case 'searchPlace': return searchPlace(event)
    case 'demoPlaces': return demoPlaces(event)
    case 'regeo': return regeo(event)
    case 'createComplaint': return createComplaint(event)
    case 'myComplaints': return myComplaints(event)
    case 'callState': return callState(event)
    case 'startCall': return startCall(event)
    case 'answerCall': return answerCall(event)
    case 'endCall': return endCall(event)
    default: throw new ApiError('未知的 action: ' + event.action)
  }
})
