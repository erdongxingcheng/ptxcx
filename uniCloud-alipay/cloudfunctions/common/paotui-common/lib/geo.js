/**
 * 地理计算工具（只在云函数里使用）
 *
 * ★ 核心安全原则：
 *   所有距离计算都必须使用「数据库里的坐标」或「服务端实时查询到的骑手坐标」，
 *   绝不使用前端传上来的“距离”“是否在范围内”等字段，前端只负责展示。
 */

const EARTH_RADIUS_KM = 6371.0088 // 地球平均半径（公里）

function toRad(deg) {
  return (deg * Math.PI) / 180
}

/**
 * Haversine 公式计算两点球面距离
 * @returns {number} 公里（未取整）
 */
function distanceKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(Number(lat2) - Number(lat1))
  const dLng = toRad(Number(lng2) - Number(lng1))
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return EARTH_RADIUS_KM * c
}

/** 保留 n 位小数 */
function round(v, n = 2) {
  const p = Math.pow(10, n)
  return Math.round(Number(v) * p) / p
}

/** 里程取整（计价展示用，保留 2 位） */
function roundKm(km) {
  return round(km, 2)
}

/**
 * 判断某个坐标点是否在圆内
 * @param {{lat:number,lng:number}} point 被判断的点（订单取件点）
 * @param {{lat:number,lng:number}} center 圆心（骑手当前位置）
 * @param {number} radiusKm 半径（公里）
 */
function inRadius(point, center, radiusKm) {
  if (!point || !center) return false
  const d = distanceKm(center.lat, center.lng, point.lat, point.lng)
  return d <= Number(radiusKm)
}

/** 坐标合法性校验 */
function isValidCoord(p) {
  if (!p) return false
  const lat = Number(p.lat)
  const lng = Number(p.lng)
  return !isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)
}

/** 经纬度换算成简短文本 */
function coordText(p) {
  if (!isValidCoord(p)) return '-'
  return `${round(p.lat, 5)}, ${round(p.lng, 5)}`
}

module.exports = {
  distanceKm,
  round,
  roundKm,
  inRadius,
  isValidCoord,
  coordText,
  EARTH_RADIUS_KM
}
