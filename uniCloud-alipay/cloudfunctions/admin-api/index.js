'use strict'
/**
 * Web 管理后台云函数
 * 动作：dashboard / users / userOrders / riders / auditRider / riderPenalty
 *       getConfig / saveConfig / orders / assignOrder / cancelOrder / changeStatus
 *       complaints / handleComplaint
 *
 * 所有动作都要求管理员 token（authAdmin）
 */
const {
  run, ApiError, authAdmin, getConfig, now, toTs, money, distanceKm, roundKm
} = require('paotui-common')

const db = uniCloud.database()
const _ = db.command

/** 模糊查询用正则（uniCloud 必须用 db.RegExp，不能直接用 JS 正则对象） */
function reg(keyword) {
  const safe = String(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new db.RegExp({ regexp: safe, options: 'i' })
}

/** 今天 0 点的时间戳 */
function todayStart() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/* ------------------------- 数据看板 ------------------------- */
async function dashboard(event) {
  await authAdmin(event)
  const start = todayStart()

  const [todayOrders, todayDone, onlineRiders, pendingRider, pendingComplaint, allOrders, riders, allCount, timeoutLogs] = await Promise.all([
    db.collection('orders').where({ createdAt: _.gte(start) }).count(),
    db.collection('orders').where({ status: 'completed', completedAt: _.gte(start) }).count(),
    db.collection('riders').where({ online: true }).count(),
    db.collection('riders').where({ auditStatus: 'pending' }).count(),
    db.collection('complaints').where({ status: 'pending' }).count(),
    db.collection('orders').where({ status: 'completed' }).limit(200).get(),
    db.collection('riders').where({ auditStatus: 'approved' }).count(),
    db.collection('orders').count(),
    db.collection('op_logs').where({ type: 'order_timeout' }).count()
  ])

  const totalAmount = allOrders.data.reduce((s, o) => s + Number((o.fee && o.fee.total) || 0), 0)
  const todayList = await db.collection('orders').where({ createdAt: _.gte(start) }).limit(200).get()
  const todayAmount = todayList.data
    .filter((o) => o.paidAt)
    .reduce((s, o) => s + Number((o.fee && o.fee.total) || 0), 0)

  return {
    todayOrders: todayOrders.total,
    todayDone: todayDone.total,
    todayAmount: money(todayAmount),
    onlineRiders: onlineRiders.total,
    totalRiders: riders.total,
    pendingRider: pendingRider.total,
    pendingComplaint: pendingComplaint.total,
    totalOrders: allCount.total,
    timeoutLogs: timeoutLogs.total,
    totalAmount: money(totalAmount),
    // 最近 7 天订单趋势
    trend: await sevenDayTrend()
  }
}

async function sevenDayTrend() {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - i)
    const start = d.getTime()
    const end = start + 24 * 3600 * 1000
    const c = await db.collection('orders').where({ createdAt: _.gte(start).and(_.lt(end)) }).count()
    days.push({ label: `${d.getMonth() + 1}/${d.getDate()}`, value: c.total })
  }
  return days
}

/**
 * 超时未接单扫描（需求：长时间无人接单后台日志记录，不自动扩半径）
 * 每次后台加载订单列表时顺带扫一遍，把超过 10 分钟仍无人接单的订单写入 op_logs，
 * 并给订单打上 timeoutLogged 标记，避免重复记录。
 */
const ORDER_TIMEOUT = 10 * 60 * 1000
async function sweepTimeoutOrders() {
  try {
    const res = await db.collection('orders')
      .where({ status: 'pending', riderId: '', timeoutLogged: _.neq(true) })
      .limit(50).get()
    for (const o of res.data) {
      if (now() - toTs(o.createdAt) < ORDER_TIMEOUT) continue
      await db.collection('op_logs').add({
        type: 'order_timeout',
        orderId: o._id,
        orderNo: o.orderNo,
        message: `订单 ${o.orderNo} 超过 ${ORDER_TIMEOUT / 60000} 分钟无人接单（取件点：${o.pickup && o.pickup.name}）`,
        createdAt: now()
      })
      await db.collection('orders').doc(o._id).update({ timeoutLogged: true })
    }
  } catch (e) {
    console.warn('超时扫描失败', e.message)
  }
}

/* ------------------------- 用户管理 ------------------------- */
async function users(event) {
  await authAdmin(event)
  const keyword = String(event.keyword || '').trim()
  const page = Math.max(1, Number(event.page) || 1)
  const size = 20

  const conds = [{ isAdmin: false }]
  if (keyword) conds.push(_.or([{ phone: reg(keyword) }, { nickname: reg(keyword) }]))
  const cond = conds.length === 1 ? conds[0] : _.and(conds)

  const query = db.collection('users').where(cond)
  const res = await query.orderBy('createdAt', 'desc').skip((page - 1) * size).limit(size).get()
  const countRes = await query.count()

  return {
    list: res.data.map((u) => ({
      _id: u._id, phone: u.phone, nickname: u.nickname,
      balance: money(u.balance), status: u.status === 0 ? 0 : 1,
      roles: u.roles || ['user'], createdAt: u.createdAt
    })),
    total: countRes.total, page
  }
}

async function toggleUser(event) {
  await authAdmin(event)
  const { userId, status } = event
  if (!userId) throw new ApiError('缺少用户 ID')
  await db.collection('users').doc(userId).update({ status: Number(status) === 0 ? 0 : 1 })
  return { ok: true }
}

async function userOrders(event) {
  await authAdmin(event)
  if (!event.userId) throw new ApiError('缺少用户 ID')
  const res = await db.collection('orders').where({ userId: event.userId })
    .orderBy('createdAt', 'desc').limit(50).get()
  return { list: res.data }
}

/* ------------------------- 骑手管理 ------------------------- */
async function riders(event) {
  await authAdmin(event)
  const auditStatus = event.auditStatus || ''
  const keyword = String(event.keyword || '').trim()

  const cond = {}
  if (auditStatus) cond.auditStatus = auditStatus
  if (keyword) cond.name = reg(keyword)

  const res = await db.collection('riders').where(cond)
    .orderBy('createdAt', 'desc').limit(100).get()

  // 计算骑手位置是否新鲜（超过 5 分钟视为失联）
  const TTL = 5 * 60 * 1000
  const list = res.data.map((r) => Object.assign({}, r, {
    locationFresh: r.locationUpdatedAt ? (Date.now() - toTs(r.locationUpdatedAt) < TTL) : false,
    locationText: r.lat ? `${roundKm(r.lat)} , ${roundKm(r.lng)}` : '暂无定位',
    balance: money(r.balance),
    totalIncome: money(r.totalIncome)
  }))
  return { list }
}

/** 骑手审核：通过 / 驳回 */
async function auditRider(event) {
  await authAdmin(event)
  const { riderId, pass, remark } = event
  if (!riderId) throw new ApiError('缺少骑手 ID')
  await db.collection('riders').doc(riderId).update({
    auditStatus: pass ? 'approved' : 'rejected',
    auditRemark: String(remark || ''),
    auditedAt: now(),
    online: false
  })
  return { ok: true }
}

/** 骑手奖惩记录（模拟） */
async function riderPenalty(event) {
  await authAdmin(event)
  const { riderId, type, amount, reason } = event
  if (!riderId) throw new ApiError('缺少骑手 ID')

  const res = await db.collection('riders').doc(riderId).get()
  const rider = res.data && res.data[0]
  if (!rider) throw new ApiError('骑手不存在')

  const log = {
    type: type === 'reward' ? 'reward' : 'penalty',
    amount: money(amount),
    reason: String(reason || ''),
    at: now()
  }
  const penaltyLog = (rider.penaltyLog || []).concat([log])

  // 奖励加余额 / 罚款扣余额
  const delta = log.type === 'reward' ? log.amount : -log.amount
  await db.collection('riders').doc(riderId).update({
    penaltyLog,
    balance: money(Math.max(0, Number(rider.balance || 0) + delta))
  })
  return { ok: true, log }
}

/* ------------------------- 区域 & 计价配置 ------------------------- */
async function getConfigAction(event) {
  await authAdmin(event)
  const config = await getConfig()
  return config
}

async function saveConfig(event) {
  await authAdmin(event)
  const fields = ['defaultRadius', 'maxDistance', 'startFee', 'includeKm', 'pricePerKm', 'urgentFee', 'city', 'amapKey', 'servicePhone']
  const data = { updatedAt: now() }
  for (const f of fields) {
    if (event[f] !== undefined && event[f] !== '') {
      data[f] = ['city', 'amapKey', 'servicePhone'].includes(f)
        ? String(event[f])
        : Number(event[f])
    }
  }
  // 通话设置单独处理：开关要能关掉（false/0），号码要能清空（''）
  if (event.realCallEnabled !== undefined) {
    data.realCallEnabled = !!Number(event.realCallEnabled)
  }
  if (event.realCallPhone !== undefined) {
    const p = String(event.realCallPhone).trim()
    if (p && !/^[\d\-+() ]{6,20}$/.test(p)) throw new ApiError('演示手机号格式不正确')
    data.realCallPhone = p
  }
  // 基本合法性校验，避免演示时配出负数
  const numericRules = {
    defaultRadius: [0.5, 30], maxDistance: [1, 100],
    startFee: [0, 999], includeKm: [0, 50], pricePerKm: [0, 99], urgentFee: [0, 999]
  }
  for (const [k, [min, max]] of Object.entries(numericRules)) {
    if (data[k] !== undefined && (data[k] < min || data[k] > max)) {
      throw new ApiError(`${k} 需在 ${min} ~ ${max} 之间`)
    }
  }

  const exist = await db.collection('config').doc('platform').get().catch(() => ({ data: [] }))
  if (exist.data && exist.data.length) {
    await db.collection('config').doc('platform').update(data)
  } else {
    await db.collection('config').add(Object.assign({ _id: 'platform' }, data))
  }
  return getConfig()
}

/* ------------------------- 订单管理 ------------------------- */
async function orders(event) {
  await authAdmin(event)
  await sweepTimeoutOrders()
  const status = event.status || ''
  const keyword = String(event.keyword || '').trim()
  const page = Math.max(1, Number(event.page) || 1)
  const size = 20

  const conds = []
  if (status && status !== 'all') {
    conds.push(status === 'doing' ? { status: _.in(['accepted', 'picked']) } : { status })
  }
  if (keyword) {
    conds.push(_.or([
      { orderNo: reg(keyword) },
      { userPhone: reg(keyword) },
      { riderName: reg(keyword) }
    ]))
  }
  const cond = conds.length === 0 ? {} : (conds.length === 1 ? conds[0] : _.and(conds))

  const res = await db.collection('orders').where(cond)
    .orderBy('createdAt', 'desc').skip((page - 1) * size).limit(size).get()
  const countRes = await db.collection('orders').where(cond).count()

  return {
    list: res.data.map((o) => Object.assign({}, o, {
      pickupDistanceText: o.grabDistance ? `${o.grabDistance} km` : '-'
    })),
    total: countRes.total, page, size
  }
}

/** 手动派单：管理员直接把订单指派给某个骑手（不受半径围栏限制，人工兜底） */
async function assignOrder(event) {
  await authAdmin(event)
  const { orderId, riderId } = event
  if (!orderId || !riderId) throw new ApiError('缺少订单或骑手')

  const oRes = await db.collection('orders').doc(orderId).get()
  const order = oRes.data && oRes.data[0]
  if (!order) throw new ApiError('订单不存在')
  if (!['pending', 'pending_pay'].includes(order.status)) throw new ApiError('该订单当前状态不可派单')

  const rRes = await db.collection('riders').doc(riderId).get()
  const rider = rRes.data && rRes.data[0]
  if (!rider) throw new ApiError('骑手不存在')
  if (rider.auditStatus !== 'approved') throw new ApiError('该骑手尚未通过审核')

  // 记录派单时骑手到取件点的距离，方便答辩时对比“手动派单 vs 围栏自动派单”
  const distance = rider.lat ? roundKm(distanceKm(rider.lat, rider.lng, order.pickup.lat, order.pickup.lng)) : 0

  await db.collection('orders').doc(orderId).update({
    status: 'accepted',
    riderId: rider._id,
    riderName: rider.name,
    riderPhone: rider.phone,
    acceptedAt: now(),
    assignedBy: 'admin',
    grabDistance: distance
  })
  return { ok: true, distance }
}

/** 人工取消订单 */
async function cancelOrder(event) {
  await authAdmin(event)
  const { orderId, reason } = event
  const oRes = await db.collection('orders').doc(orderId).get()
  const order = oRes.data && oRes.data[0]
  if (!order) throw new ApiError('订单不存在')
  if (['completed', 'cancelled'].includes(order.status)) throw new ApiError('该订单已结束')

  await db.collection('orders').doc(orderId).update({
    status: 'cancelled',
    cancelledAt: now(),
    cancelledBy: 'admin',
    cancelReason: String(reason || '管理员取消')
  })
  return { ok: true }
}

/** 修改订单状态（演示用：可强制把订单置为任意状态） */
async function changeStatus(event) {
  await authAdmin(event)
  const { orderId, status } = event
  const allow = ['pending', 'accepted', 'picked', 'completed', 'cancelled']
  if (!allow.includes(status)) throw new ApiError('非法的状态值')

  const data = { status, updatedBy: 'admin', updatedAt: now() }
  if (status === 'completed') data.completedAt = now()
  if (status === 'cancelled') { data.cancelledAt = now(); data.cancelledBy = 'admin' }
  await db.collection('orders').doc(orderId).update(data)
  return { ok: true }
}

/* ------------------------- 售后工单 ------------------------- */
async function complaints(event) {
  await authAdmin(event)
  const status = event.status || ''
  const cond = status ? { status } : {}
  const res = await db.collection('complaints').where(cond)
    .orderBy('createdAt', 'desc').limit(100).get()
  return { list: res.data }
}

async function handleComplaint(event) {
  await authAdmin(event)
  const { complaintId, reply } = event
  if (!complaintId) throw new ApiError('缺少工单 ID')
  await db.collection('complaints').doc(complaintId).update({
    status: 'done',
    reply: String(reply || '已处理'),
    handledAt: now()
  })
  return { ok: true }
}

exports.main = run(async (event) => {
  switch (event.action) {
    case 'dashboard': return dashboard(event)
    case 'users': return users(event)
    case 'toggleUser': return toggleUser(event)
    case 'userOrders': return userOrders(event)
    case 'riders': return riders(event)
    case 'auditRider': return auditRider(event)
    case 'riderPenalty': return riderPenalty(event)
    case 'getConfig': return getConfigAction(event)
    case 'saveConfig': return saveConfig(event)
    case 'orders': return orders(event)
    case 'assignOrder': return assignOrder(event)
    case 'cancelOrder': return cancelOrder(event)
    case 'changeStatus': return changeStatus(event)
    case 'complaints': return complaints(event)
    case 'handleComplaint': return handleComplaint(event)
    default: throw new ApiError('未知的 action: ' + event.action)
  }
})
