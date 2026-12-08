/**
 * 云函数公共能力：统一响应 / 异常 / 登录态 / 平台配置 / 计价
 */

/** 业务异常：被 run() 捕获后转成 { code, msg } 返回给前端 */
class ApiError extends Error {
  constructor(msg, code = 400) {
    super(msg)
    this.code = code
  }
}

/**
 * 统一包装云函数入口：所有分支都返回 { code, data, msg }
 * code = 0 表示成功，其余为业务错误码
 */
function run(handler) {
  return async function (event, context) {
    try {
      const data = await handler(event || {}, context)
      return { code: 0, data: data === undefined ? null : data, msg: 'ok' }
    } catch (e) {
      if (e instanceof ApiError) {
        return { code: e.code, data: null, msg: e.message }
      }
      console.error('[云函数异常]', e)
      return { code: 500, data: null, msg: '服务异常：' + (e.message || '未知错误') }
    }
  }
}

/** 平台默认配置（数据库没有配置记录时兜底，保证演示一定能跑） */
const DEFAULT_CONFIG = {
  _id: 'platform',
  defaultRadius: 3,     // 平台默认接单半径（km）
  maxDistance: 10,      // 订单最大配送里程（km，取件点→收货点）
  startFee: 5,          // 起步价（元）
  includeKm: 2,         // 起步价包含里程（km）
  pricePerKm: 1.5,      // 超出部分每公里单价（元）
  urgentFee: 3,         // 加急加价（元）
  city: '北京',
  amapKey: '',          // 高德 Web 服务 key，留空则使用内置演示地点库
  servicePhone: '400-000-0000',
  realCallEnabled: false, // 是否允许真实拨号（默认关，防止误拨演示手机号）
  realCallPhone: ''     // 真实拨号时统一拨打的号码，须由管理员在后台填写
}

/** 读取平台配置 */
async function getConfig() {
  const db = uniCloud.database()
  const res = await db.collection('config').doc('platform').get().catch(() => ({ data: [] }))
  const row = res && res.data && res.data[0]
  return Object.assign({}, DEFAULT_CONFIG, row || {}, { _id: 'platform' })
}

/**
 * 计价：起步价 + 里程加价 + 加急加价
 * 注意：这里的 distance 是「取件点 → 收货点」的距离（计费用）
 *      不是「骑手 → 取件点」的距离（派单用）
 */
function calcFee(distanceKm, config, urgent) {
  const includeKm = Number(config.includeKm || 0)
  const pricePerKm = Number(config.pricePerKm || 0)
  const startFee = Number(config.startFee || 0)
  const extraKm = Math.max(0, Number(distanceKm) - includeKm)
  const distanceFee = Math.round(extraKm * pricePerKm * 100) / 100
  const urgentFee = urgent ? Number(config.urgentFee || 0) : 0
  const total = Math.round((startFee + distanceFee + urgentFee) * 100) / 100
  return {
    start: startFee,
    includeKm,
    extraKm: Math.round(extraKm * 100) / 100,
    pricePerKm,
    distance: distanceFee,
    urgent: urgentFee,
    total
  }
}

/** 生成 token */
function genToken() {
  return (
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10)
  )
}

/** 生成订单号：PT + yyMMddHHmmss + 3 位随机 */
function genOrderNo() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const stamp =
    String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
  const rnd = String(Math.floor(Math.random() * 1000)).padStart(3, '0')
  return 'PT' + stamp + rnd
}

/** 生成 4 位数字码（取件码 / 送达码） */
function genCode() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

/**
 * 校验登录态：根据 token 反查用户
 * @returns {object} user 文档
 */
async function authUser(event) {
  const token = event.token || (event.data && event.data.token)
  if (!token) throw new ApiError('未登录，请先登录', 401)
  const db = uniCloud.database()
  const res = await db.collection('users').where({ token }).limit(1).get()
  const user = res.data && res.data[0]
  if (!user) throw new ApiError('登录已失效，请重新登录', 401)
  if (user.status === 0) throw new ApiError('账号已被冻结，请联系平台', 403)
  return user
}

/** 校验管理员身份 */
async function authAdmin(event) {
  const user = await authUser(event)
  if (!user.isAdmin) throw new ApiError('无管理员权限', 403)
  return user
}

/** 取骑手档案（按 userId） */
async function getRiderByUserId(userId) {
  const db = uniCloud.database()
  const res = await db.collection('riders').where({ userId }).limit(1).get()
  return (res.data && res.data[0]) || null
}

/**
 * 骑手位置是否“新鲜”：
 * 骑手端每 30s 上报一次，超过 5 分钟没上报视为离线/失联，不再给他派单
 */
const LOCATION_TTL = 5 * 60 * 1000
function isLocationFresh(rider) {
  if (!rider || !rider.locationUpdatedAt) return false
  return Date.now() - toTs(rider.locationUpdatedAt) <= LOCATION_TTL
}

/** 骑手能否接单（已审核 + 上线 + 位置新鲜） */
function canGrab(rider) {
  if (!rider) throw new ApiError('你还不是骑手，请先提交骑手申请', 403)
  if (rider.auditStatus !== 'approved') throw new ApiError('骑手资料审核中或未通过，暂不能接单', 403)
  if (!rider.online) throw new ApiError('你当前处于休息状态，请先上线', 403)
  if (!isLocationFresh(rider)) throw new ApiError('定位信息已失效，请重新上报位置后刷新', 428)
  return true
}

/** 时间戳（毫秒） */
function now() {
  return Date.now()
}

/** 统一把数据库里的时间值转成毫秒数字（兼容 Date 对象） */
function toTs(v) {
  if (!v) return 0
  if (v instanceof Date) return v.getTime()
  return Number(v) || 0
}

/** 金额保留 2 位 */
function money(v) {
  return Math.round(Number(v || 0) * 100) / 100
}

module.exports = {
  ApiError,
  run,
  DEFAULT_CONFIG,
  getConfig,
  calcFee,
  genToken,
  genOrderNo,
  genCode,
  authUser,
  authAdmin,
  getRiderByUserId,
  isLocationFresh,
  canGrab,
  now,
  toTs,
  money,
  LOCATION_TTL
}
