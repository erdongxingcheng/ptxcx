/**
 * 通话功能前端公共层
 *
 * 设计约束：
 *  1. 来电检测复用各页面已经存在的轮询定时器，不额外起 setInterval，
 *     避免多开定时器白耗云函数调用次数（聊天页 3s / 详情页 5s / 配送页 10s）；
 *  2. 只做「检测 + 弹窗 + 跳转」，通话状态一律以云端 call_logs 为准；
 *  3. 静默失败：检测接口报错不影响原页面主流程。
 */
import { orderApi } from '@/common/api.js'

/** 跳转到通话页（用户端与骑手端共用同一个页面，靠后端返回的 myRole 区分） */
export function goCall(orderId) {
  if (!orderId) return
  uni.navigateTo({ url: `/pages/order/call?id=${orderId}` })
}

/**
 * 轮询时检测「对方打给我的来电」
 * @param {string} orderId 订单 ID
 * @param {string} notifiedCallId 上次已提示过的通话 ID，避免重复弹窗
 * @returns {Promise<string>} 本次已提示的通话 ID（供下次传入）
 */
export async function checkIncomingCall(orderId, notifiedCallId = '') {
  if (!orderId) return notifiedCallId
  try {
    const res = await orderApi('callState', { orderId, light: true }, { silent: true })
    const incoming = res && res.incoming
    if (!incoming || incoming._id === notifiedCallId) return notifiedCallId

    uni.showModal({
      title: '来电',
      content: `${incoming.callerName} 邀请你语音通话`,
      confirmText: '接听',
      cancelText: '稍后',
      success: (r) => {
        if (r.confirm) goCall(orderId)
      }
    })
    return incoming._id
  } catch (e) {
    return notifiedCallId
  }
}

/** 秒 → mm:ss */
export function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(s / 60)
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
