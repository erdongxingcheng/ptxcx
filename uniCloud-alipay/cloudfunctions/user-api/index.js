'use strict'
/**
 * 用户相关云函数
 * 动作：login / adminLogin / profile / updateProfile / coupons / wallet
 *
 * 登录规则（课程原型）：
 *   - 模拟微信授权，用手机号作为唯一标识，同一手机号在 H5 / 小程序共用一份数据
 *   - 不做真实短信验证码（固定验证码 1234 或直接跳过）
 */
const {
  run, ApiError, authUser, authAdmin, genToken, now, money
} = require('paotui-common')

const db = uniCloud.database()

/** 新用户默认赠送模拟余额（方便演示“余额支付”） */
const INIT_BALANCE = 100

async function findUserByPhone(phone) {
  const res = await db.collection('users').where({ phone }).limit(1).get()
  return (res.data && res.data[0]) || null
}

/** 模拟微信一键授权登录 */
async function login(event) {
  const phone = String(event.phone || '').trim()
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new ApiError('请输入正确的手机号')

  let user = await findUserByPhone(phone)
  if (!user) {
    const doc = {
      phone,
      nickname: '用户' + phone.slice(-4),
      avatar: '',
      roles: ['user'],
      balance: INIT_BALANCE,
      isAdmin: false,
      status: 1,
      token: genToken(),
      createdAt: now()
    }
    const add = await db.collection('users').add(doc)
    user = Object.assign({ _id: add.id }, doc)
  } else {
    if (user.status === 0) throw new ApiError('该手机号已被冻结，请联系平台', 403)
    const token = genToken()
    await db.collection('users').doc(user._id).update({ token, lastLoginAt: now() })
    user.token = token
  }

  // 顺带返回骑手档案，前端据此决定是否显示“骑手中心”
  const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
  const rider = (riderRes.data && riderRes.data[0]) || null

  return {
    token: user.token,
    user: publicUser(user),
    rider: rider ? publicRider(rider) : null
  }
}

/** 后台账号密码登录（原型：密码明文比对，不用于真实环境） */
async function adminLogin(event) {
  const account = String(event.account || '').trim()
  const password = String(event.password || '').trim()
  if (!account || !password) throw new ApiError('请输入账号和密码')

  // 支持用手机号或昵称（账号名）登录
  let res = await db.collection('users').where({ isAdmin: true, phone: account }).limit(1).get()
  if (!res.data || !res.data.length) {
    res = await db.collection('users').where({ isAdmin: true, nickname: account }).limit(1).get()
  }
  const user = res.data && res.data[0]
  if (!user) throw new ApiError('管理员账号不存在')
  if (user.password !== password) throw new ApiError('密码错误')

  const token = genToken()
  await db.collection('users').doc(user._id).update({ token, lastLoginAt: now() })
  return { token, user: publicUser(user) }
}

async function profile(event) {
  const user = await authUser(event)
  const riderRes = await db.collection('riders').where({ userId: user._id }).limit(1).get()
  const rider = (riderRes.data && riderRes.data[0]) || null
  return { user: publicUser(user), rider: rider ? publicRider(rider) : null }
}

async function updateProfile(event) {
  const user = await authUser(event)
  const data = {}
  if (event.nickname) data.nickname = String(event.nickname).slice(0, 20)
  if (event.avatar) data.avatar = String(event.avatar)
  // 自定义联系电话：留空恢复默认（登录手机号）；填写须为合法手机号
  if (event.callPhone !== undefined) {
    const p = String(event.callPhone || '').trim()
    if (p && !/^1[3-9]\d{9}$/.test(p)) throw new ApiError('联系电话须为 1[3-9] 开头的 11 位手机号')
    data.callPhone = p
  }
  await db.collection('users').doc(user._id).update(data)
  return Object.assign(publicUser(user), data)
}

/** 模拟优惠券（不做核销逻辑，仅展示） */
async function coupons() {
  return [
    { id: 'c1', title: '新用户立减 3 元', amount: 3, threshold: 0, expireAt: '2026-12-31', used: false },
    { id: 'c2', title: '满 15 减 5', amount: 5, threshold: 15, expireAt: '2026-12-31', used: false },
    { id: 'c3', title: '加急订单免加急费', amount: 3, threshold: 0, expireAt: '2026-12-31', used: true }
  ]
}

/** 用户钱包（余额 + 消费记录，从订单里取已支付订单） */
async function wallet(event) {
  const user = await authUser(event)
  const res = await db.collection('orders')
    .where({ userId: user._id, paidAt: db.command.gt(0) })
    .orderBy('createdAt', 'desc').limit(50).get()
  const logs = res.data.map((o) => ({
    _id: o._id,
    title: (o.type === 'buy' ? '帮我买 · ' : '帮我送 · ') + o.pickup.name + ' → ' + o.delivery.name,
    amount: -Number(o.fee && o.fee.total || 0),
    createdAt: o.paidAt || o.createdAt
  }))
  const totalPay = logs.reduce((s, l) => s + Math.abs(l.amount), 0)
  return { balance: money(user.balance), logs, totalPay: money(totalPay) }
}

/** 输出给前端的用户字段（去掉 token 等敏感字段） */
function publicUser(u) {
  return {
    _id: u._id,
    phone: u.phone,
    callPhone: u.callPhone || '',
    nickname: u.nickname,
    avatar: u.avatar || '',
    roles: u.roles || ['user'],
    balance: money(u.balance),
    isAdmin: !!u.isAdmin,
    status: u.status === 0 ? 0 : 1,
    createdAt: u.createdAt
  }
}

function publicRider(r) {
  return {
    _id: r._id,
    userId: r.userId,
    name: r.name,
    phone: r.phone,
    auditStatus: r.auditStatus,
    auditRemark: r.auditRemark || '',
    online: !!r.online,
    radius: r.radius || 3,
    totalIncome: money(r.totalIncome),
    lat: r.lat,
    lng: r.lng,
    locationUpdatedAt: r.locationUpdatedAt || 0,
    rating: r.rating || 5
  }
}

exports.main = run(async (event) => {
  switch (event.action) {
    case 'login': return login(event)
    case 'adminLogin': return adminLogin(event)
    case 'profile': return profile(event)
    case 'updateProfile': return updateProfile(event)
    case 'coupons': return coupons(event)
    case 'wallet': return wallet(event)
    default: throw new ApiError('未知的 action: ' + event.action)
  }
})
