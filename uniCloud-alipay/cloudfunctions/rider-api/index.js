'use strict'
/**
 * 骑手端云函数 —— 半径围栏就近派单（★ 全项目最核心的逻辑）
 *
 * 两个距离概念必须分开：
 *   ① 骑手当前位置 → 订单取件点   ：决定「能不能看到订单 / 能不能抢单」（派单围栏）
 *   ② 订单取件点   → 收货点       ：决定「这一单收多少钱」（计价，在 order-api 里算）
 *
 * 三道防线（全部在后端）：
 *   1) 订单大厅 hall：只返回骑手半径内的订单（远单根本不下发）
 *   2) 抢单 grab：立刻重新查库拿骑手实时坐标，二次算距离，超范围直接拒绝
 *   3) 原子更新：where(status='pending' 且 riderId 为空)，防止两名骑手同时抢到
 */
const {
  run, ApiError, authUser, getConfig, getRiderByUserId, canGrab,
  isLocationFresh, distanceKm, roundKm, now, money, LOCATION_TTL
} = require('paotui-common')

const db = uniCloud.database()
const _ = db.command

const STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  PICKED: 'picked',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
}

/** 有效接单半径 = min(平台全局半径, 骑手自定义半径) */
function effectiveRadius(config, rider) {
  const platform = Number(config.defaultRadius) || 3
  const self = Number(rider.radius) || platform
  return Math.min(platform, self)
}

/* ------------------------- 注册 / 资料 ------------------------- */

/** 骑手注册（提交后等后台审核，模拟） */
async function register(event) {
  const user = await authUser(event)
  const name = String(event.name || '').trim()
  const idCard = String(event.idCard || '').trim()
  const photo = String(event.photo || '')
  const phone = String(event.phone || user.phone).trim()

  if (!name) throw new ApiError('请填写真实姓名')
  if (!/^\d{17}[\dXx]$/.test(idCard)) throw new ApiError('身份证号格式不正确（18 位）')
  if (!photo) throw new ApiError('请上传本人照片')
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new ApiError('手机号格式不正确')

  const exist = await getRiderByUserId(user._id)
  if (exist && exist.auditStatus === 'approved') throw new ApiError('你已经是认证骑手，无需重复注册')
  if (exist && exist.auditStatus === 'pending') throw new ApiError('资料正在审核中，请耐心等待')

  const doc = {
    userId: user._id,
    phone,
    name,
    idCard,
    photo,
    auditStatus: 'pending',   // pending / approved / rejected
    auditRemark: '',
    online: false,
    radius: 3,                // 骑手自定义接单半径（km），不能超过平台半径
    lat: 0,
    lng: 0,
    locationUpdatedAt: 0,
    totalIncome: 0,
    balance: 0,               // 可提现余额
    rating: 5,
    reviewCount: 0,
    orderCount: 0,
    penaltyLog: [],
    createdAt: now()
  }

  let riderId
  if (exist) {
    await db.collection('riders').doc(exist._id).update(doc)
    riderId = exist._id
  } else {
    const res = await db.collection('riders').add(doc)
    riderId = res.id
  }

  // 账号标记骑手角色
  const roles = Array.isArray(user.roles) ? user.roles.slice() : ['user']
  if (!roles.includes('rider')) roles.push('rider')
  await db.collection('users').doc(user._id).update({ roles })

  return status(event)
}

/** 骑手端首页数据：资料 / 审核状态 / 在线开关 / 半径 / 收入 + 平台配置 */
async function status(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  const config = await getConfig()
  return {
    isRider: !!rider,
    rider: rider || null,
    config: {
      defaultRadius: Number(config.defaultRadius),
      maxDistance: Number(config.maxDistance),
      startFee: Number(config.startFee),
      includeKm: Number(config.includeKm),
      pricePerKm: Number(config.pricePerKm),
      urgentFee: Number(config.urgentFee),
      servicePhone: config.servicePhone
    },
    effectiveRadius: rider ? effectiveRadius(config, rider) : Number(config.defaultRadius),
    locationTtl: LOCATION_TTL
  }
}

/** 上线 / 休息 */
async function toggleOnline(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) throw new ApiError('请先提交骑手注册申请', 403)
  if (rider.auditStatus !== 'approved') throw new ApiError('审核通过后才能上线接单', 403)

  const online = !!event.online
  // 上线必须带有当前定位，否则无法参与围栏派单
  if (online && !(isLocationFresh(rider))) {
    const lat = Number(event.lat)
    const lng = Number(event.lng)
    if (!lat || !lng) throw new ApiError('上线前请先授权定位，获取当前位置')
    await db.collection('riders').doc(rider._id).update({
      online: true, lat, lng, locationUpdatedAt: now()
    })
    return { online: true }
  }
  await db.collection('riders').doc(rider._id).update({ online })
  return { online }
}

/** 骑手自定义接单半径（取平台半径与自定义值的较小值） */
async function setRadius(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) throw new ApiError('请先注册骑手', 403)

  const config = await getConfig()
  const radius = Number(event.radius)
  if (!radius || radius < 0.5 || radius > 20) throw new ApiError('接单半径请设置在 0.5 ~ 20 km 之间')

  const finalRadius = Math.min(radius, Number(config.defaultRadius))
  await db.collection('riders').doc(rider._id).update({ radius: finalRadius })
  return {
    radius: finalRadius,
    platformRadius: Number(config.defaultRadius),
    tip: finalRadius < radius ? `自定义半径超过平台上限，已按平台 ${config.defaultRadius} km 生效` : ''
  }
}

/**
 * 骑手位置上报（前端每 30s 调用一次，模拟实时定位）
 * 同时把位置追加到「进行中订单」的轨迹里，用户端据此画模拟实时轨迹
 */
async function reportLocation(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) throw new ApiError('请先注册骑手', 403)

  const lat = Number(event.lat)
  const lng = Number(event.lng)
  if (!lat || !lng) throw new ApiError('坐标无效')

  await db.collection('riders').doc(rider._id).update({
    lat, lng, locationUpdatedAt: now()
  })

  // 追加轨迹点（给配送中的订单）
  try {
    const res = await db.collection('orders').where({
      riderId: rider._id,
      status: _.in([STATUS.ACCEPTED, STATUS.PICKED])
    }).limit(20).get()
    for (const o of res.data) {
      const track = Array.isArray(o.track) ? o.track.slice(-79) : []
      const last = track[track.length - 1]
      // 位置变化超过 ~10m 才记录，避免轨迹点爆炸
      if (last && distanceKm(last.lat, last.lng, lat, lng) < 0.01) continue
      track.push({ lat, lng, ts: now() })
      await db.collection('orders').doc(o._id).update({ track })
    }
  } catch (e) {
    console.warn('轨迹写入失败（不影响主流程）', e.message)
  }

  return { lat, lng, at: now() }
}

/* ------------------------- 订单大厅（围栏） ------------------------- */

/**
 * 订单大厅：只返回「骑手当前位置 → 取件点」在有效半径内的待接单订单
 * 不传任何前端距离，全部后端计算
 */
async function hall(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  canGrab(rider) // 未审核 / 休息 / 位置失效 直接抛错

  const config = await getConfig()
  const radius = effectiveRadius(config, rider)

  const res = await db.collection('orders')
    .where({ status: STATUS.PENDING, riderId: '' })
    .orderBy('createdAt', 'desc')
    .limit(100)
    .get()

  // ★ 围栏过滤：逐一计算 骑手 → 取件点 距离
  const list = []
  for (const o of res.data) {
    if (!o.pickup || o.pickup.lat === undefined) continue
    const d = distanceKm(rider.lat, rider.lng, o.pickup.lat, o.pickup.lng)
    if (d <= radius) {
      list.push(Object.assign({}, o, {
        pickupDistance: roundKm(d),      // 骑手到取件点（派单用）
        deliveryDistance: o.distance     // 取件点到收货点（计费用）
      }))
    }
  }
  list.sort((a, b) => a.pickupDistance - b.pickupDistance)

  return {
    list,
    radius,
    platformRadius: Number(config.defaultRadius),
    riderRadius: Number(rider.radius),
    riderLocation: { lat: rider.lat, lng: rider.lng },
    total: list.length,
    tip: `当前展示 ${radius} km 内 ${list.length} 个订单`
  }
}

/**
 * 抢单（★ 二次校验）
 * 前端页面上显示“3km 内”，但真正决定能不能接单的是这里的实时计算
 */
async function grab(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  canGrab(rider)

  const orderId = event.orderId
  if (!orderId) throw new ApiError('缺少订单号')

  // ① 重新读订单（不看前端缓存）
  const oRes = await db.collection('orders').doc(orderId).get()
  const order = oRes.data && oRes.data[0]
  if (!order) throw new ApiError('订单不存在')
  if (order.status !== STATUS.PENDING || order.riderId) throw new ApiError('该订单已被其他骑手接走')

  // ② 重新读骑手最新坐标（★ 不信任前端传来的坐标）
  const rRes = await db.collection('riders').doc(rider._id).get()
  const fresh = rRes.data && rRes.data[0]
  if (!fresh || !isLocationFresh(fresh)) {
    throw new ApiError('你的定位已失效，请先重新上报位置', 428)
  }

  const config = await getConfig()
  const radius = effectiveRadius(config, fresh)
  const distance = roundKm(distanceKm(fresh.lat, fresh.lng, order.pickup.lat, order.pickup.lng))

  // ③ 二次校验距离
  if (distance > radius) {
    throw new ApiError(
      `距离过远，无法抢单（你距取件点 ${distance} km，接单半径 ${radius} km）`, 4002
    )
  }

  // ④ 原子更新：只有仍是「待接单且无人接」的订单才能被抢到
  const upd = await db.collection('orders').where({
    _id: orderId,
    status: STATUS.PENDING,
    riderId: ''
  }).update({
    status: STATUS.ACCEPTED,
    riderId: fresh._id,
    riderName: fresh.name,
    riderPhone: fresh.phone,
    acceptedAt: now(),
    grabDistance: distance // 记录抢单时的实际距离，便于后台核查
  })

  if (!upd.updated) throw new ApiError('手慢了，订单已被其他骑手接走')

  return { orderId, distance, radius, status: STATUS.ACCEPTED }
}

/* ------------------------- 配送流程 ------------------------- */

async function getMyOrder(rider, orderId) {
  const res = await db.collection('orders').doc(orderId).get()
  const order = res.data && res.data[0]
  if (!order) throw new ApiError('订单不存在')
  if (order.riderId !== rider._id) throw new ApiError('这不是你的订单', 403)
  return order
}

/** 已到达取件点 */
async function arrive(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  const order = await getMyOrder(rider, event.orderId)
  if (order.status !== STATUS.ACCEPTED) throw new ApiError('订单状态不允许此操作')
  await db.collection('orders').doc(order._id).update({ arrivedAt: now() })
  return { ok: true }
}

/** 已取件（可上传凭证照片） */
async function pickup(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  const order = await getMyOrder(rider, event.orderId)
  if (order.status !== STATUS.ACCEPTED) throw new ApiError('订单状态不允许此操作')

  // 取件码核对（骑手向用户索取；原型允许留空以便快速演示）
  const code = String(event.pickupCode || '').trim()
  if (code && code !== order.pickupCode) throw new ApiError('取件码不正确')

  await db.collection('orders').doc(order._id).update({
    status: STATUS.PICKED,
    pickedAt: now(),
    pickupPhoto: String(event.photo || '')
  })
  return { status: STATUS.PICKED }
}

/**
 * 确认送达：必须输入用户提供的 4 位送达码
 * 完成时结算骑手收入（模拟，不涉及真实分账）
 */
async function deliver(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  const order = await getMyOrder(rider, event.orderId)
  if (order.status !== STATUS.PICKED) throw new ApiError('请先确认已取件')

  const code = String(event.deliveryCode || '').trim()
  if (!code) throw new ApiError('请输入送达码')
  if (code !== order.deliveryCode) throw new ApiError('送达码不正确，请与用户核对')

  const income = money(order.fee.total)
  await db.collection('orders').doc(order._id).update({
    status: STATUS.COMPLETED,
    deliveredAt: now(),
    completedAt: now()
  })

  await db.collection('riders').doc(rider._id).update({
    totalIncome: money(Number(rider.totalIncome || 0) + income),
    balance: money(Number(rider.balance || 0) + income),
    orderCount: Number(rider.orderCount || 0) + 1
  })

  await db.collection('wallet_logs').add({
    riderId: rider._id,
    userId: rider.userId,
    orderId: order._id,
    orderNo: order.orderNo,
    type: 'income',
    amount: income,
    remark: `订单 ${order.orderNo} 配送收入`,
    createdAt: now()
  })

  return { status: STATUS.COMPLETED, income }
}

/** 骑手订单列表 */
async function myOrders(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) return { list: [] }

  const stage = event.stage || 'doing'
  const where = { riderId: rider._id }
  if (stage === 'doing') where.status = _.in([STATUS.ACCEPTED, STATUS.PICKED])
  else if (stage === 'done') where.status = STATUS.COMPLETED
  else if (stage === 'cancelled') where.status = STATUS.CANCELLED

  const res = await db.collection('orders').where(where)
    .orderBy('createdAt', 'desc').limit(50).get()
  return { list: res.data }
}

/* ------------------------- 钱包 ------------------------- */

async function wallet(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) throw new ApiError('请先注册骑手', 403)

  const res = await db.collection('wallet_logs').where({ riderId: rider._id })
    .orderBy('createdAt', 'desc').limit(50).get()
  return {
    totalIncome: money(rider.totalIncome),
    balance: money(rider.balance),
    orderCount: Number(rider.orderCount || 0),
    logs: res.data
  }
}

/** 模拟提现：不对接真实支付，点一下直接成功 */
async function withdraw(event) {
  const user = await authUser(event)
  const rider = await getRiderByUserId(user._id)
  if (!rider) throw new ApiError('请先注册骑手', 403)

  const amount = money(event.amount)
  const balance = money(rider.balance)
  if (!amount || amount <= 0) throw new ApiError('请输入提现金额')
  if (amount > balance) throw new ApiError('可提现余额不足')

  await db.collection('riders').doc(rider._id).update({ balance: money(balance - amount) })
  await db.collection('wallet_logs').add({
    riderId: rider._id,
    userId: rider.userId,
    type: 'withdraw',
    amount: -amount,
    remark: '模拟提现（未对接真实支付）',
    createdAt: now()
  })
  return { balance: money(balance - amount), msg: '提现成功（模拟）' }
}

exports.main = run(async (event) => {
  switch (event.action) {
    case 'register': return register(event)
    case 'status': return status(event)
    case 'toggleOnline': return toggleOnline(event)
    case 'setRadius': return setRadius(event)
    case 'reportLocation': return reportLocation(event)
    case 'hall': return hall(event)
    case 'grab': return grab(event)
    case 'arrive': return arrive(event)
    case 'pickup': return pickup(event)
    case 'deliver': return deliver(event)
    case 'myOrders': return myOrders(event)
    case 'wallet': return wallet(event)
    case 'withdraw': return withdraw(event)
    default: throw new ApiError('未知的 action: ' + event.action)
  }
})
