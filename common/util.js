/**
 * 通用工具：状态文案、时间格式化、金额、定位
 */

export const ORDER_STATUS = {
  pending_pay: { text: '待支付', cls: 'st-pending', tab: '待接单' },
  pending: { text: '待接单', cls: 'st-pending', tab: '待接单' },
  accepted: { text: '配送中', cls: 'st-doing', tab: '配送中' },
  picked: { text: '已取件', cls: 'st-doing', tab: '配送中' },
  completed: { text: '已完成', cls: 'st-done', tab: '已完成' },
  cancelled: { text: '已取消', cls: 'st-cancel', tab: '已取消' }
}

export function statusText(s) {
  return (ORDER_STATUS[s] && ORDER_STATUS[s].text) || s || '-'
}
export function statusClass(s) {
  return (ORDER_STATUS[s] && ORDER_STATUS[s].cls) || ''
}

/** 时间戳 → 文本 */
export function formatTime(ts, withTime = true) {
  if (!ts) return '-'
  const d = ts instanceof Date ? ts : new Date(Number(ts))
  if (isNaN(d.getTime())) return '-'
  const p = (n) => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  if (!withTime) return date
  return `${date} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 相对时间：刚刚 / x 分钟前 */
export function fromNow(ts) {
  if (!ts) return '暂无'
  const t = ts instanceof Date ? ts.getTime() : Number(ts)
  const diff = Date.now() - t
  if (diff < 60000) return '刚刚'
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前'
  if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前'
  return formatTime(ts, false)
}

export function money(v) {
  const n = Number(v || 0)
  return n.toFixed(2)
}

export function typeText(type) {
  return type === 'buy' ? '帮我买' : '帮我送'
}

/** 支付方式文案 */
export function payTypeText() {
  return '模拟支付'
}

/**
 * 获取当前定位
 * 拿不到定位时（H5 未授权 / 开发者工具未开启）降级到演示坐标（北京国贸），
 * 保证课程演示不会卡在权限上
 */
export const DEMO_LOCATION = { lat: 39.9087, lng: 116.461, name: '国贸地铁站（演示定位）' }

export function getLocation() {
  return new Promise((resolve) => {
    uni.getLocation({
      type: 'gcj02',
      success: (res) => resolve({ lat: res.latitude, lng: res.longitude, isDemo: false }),
      fail: () => {
        resolve({ lat: DEMO_LOCATION.lat, lng: DEMO_LOCATION.lng, isDemo: true })
      }
    })
  })
}

/** 统一确认弹窗 */
export function confirm(content, title = '提示') {
  return new Promise((resolve) => {
    uni.showModal({
      title,
      content,
      success: (res) => resolve(!!res.confirm),
      fail: () => resolve(false)
    })
  })
}

/** 简易防抖 */
export function debounce(fn, delay = 500) {
  let timer = null
  return function (...args) {
    clearTimeout(timer)
    timer = setTimeout(() => fn.apply(this, args), delay)
  }
}
