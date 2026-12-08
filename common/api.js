/**
 * 前端统一接口层：所有云函数调用都从这里走
 * 约定：云函数返回 { code, data, msg }，code === 0 表示成功
 */

const TOKEN_KEY = 'pt_token'
const USER_KEY = 'pt_user'
const RIDER_KEY = 'pt_rider'
const ADMIN_KEY = 'pt_admin_token'

export function getToken() {
  return uni.getStorageSync(TOKEN_KEY) || ''
}
export function getStoredUser() {
  return uni.getStorageSync(USER_KEY) || null
}
export function getStoredRider() {
  return uni.getStorageSync(RIDER_KEY) || null
}
export function isAdminLogin() {
  return !!uni.getStorageSync(ADMIN_KEY)
}
export function getAdminToken() {
  return uni.getStorageSync(ADMIN_KEY) || ''
}

/** 保存登录态 */
export function saveLogin(data) {
  uni.setStorageSync(TOKEN_KEY, data.token)
  uni.setStorageSync(USER_KEY, data.user)
  if (data.rider) uni.setStorageSync(RIDER_KEY, data.rider)
  else uni.removeStorageSync(RIDER_KEY)
}

export function saveRider(rider) {
  if (rider) uni.setStorageSync(RIDER_KEY, rider)
  else uni.removeStorageSync(RIDER_KEY)
}

/** 退出登录（用户端 + 骑手端共用一套账号） */
export function logout() {
  uni.removeStorageSync(TOKEN_KEY)
  uni.removeStorageSync(USER_KEY)
  uni.removeStorageSync(RIDER_KEY)
}

export function saveAdminLogin(token, user) {
  uni.setStorageSync(ADMIN_KEY, token)
  // 单独存放，避免覆盖用户端登录资料
  uni.setStorageSync('pt_admin_user', user)
}
export function getAdminUser() {
  return uni.getStorageSync('pt_admin_user') || null
}

export function adminLogout() {
  uni.removeStorageSync(ADMIN_KEY)
  uni.removeStorageSync('pt_admin_user')
}

/** 未登录时跳转登录页，返回 false 表示不能继续 */
export function requireLogin(tip = '请先登录') {
  if (getToken()) return true
  uni.showToast({ title: tip, icon: 'none' })
  setTimeout(() => uni.navigateTo({ url: '/pages/login/login' }), 400)
  return false
}

function handleAuthFail() {
  logout()
  const pages = getCurrentPages()
  const cur = pages[pages.length - 1]
  if (cur && cur.route && cur.route.indexOf('login') > -1) return
  uni.showToast({ title: '登录已失效，请重新登录', icon: 'none' })
  setTimeout(() => uni.navigateTo({ url: '/pages/login/login' }), 600)
}

/**
 * 调用云函数
 * @param {string} name 云函数名
 * @param {string} action 动作
 * @param {object} data 参数
 * @param {object} options { loading, silent }
 */
export function call(name, action, data = {}, options = {}) {
  const { loading = false, silent = false } = options
  if (loading) uni.showLoading({ title: '加载中', mask: true })

  return new Promise((resolve, reject) => {
    uniCloud.callFunction({
      name,
      data: Object.assign({ action }, data, { token: getToken() }),
      success: (res) => {
        if (loading) uni.hideLoading()
        const result = res.result || {}
        if (result.code === 0) {
          resolve(result.data)
          return
        }
        if (result.code === 401) handleAuthFail()
        if (!silent) {
          uni.showToast({ title: result.msg || '操作失败', icon: 'none', duration: 2500 })
        }
        reject(result)
      },
      fail: (err) => {
        if (loading) uni.hideLoading()
        // 把微信返回的原始错误带出来，便于定位「域名未配置 / 云函数不存在 / 网络超时」
        const raw = (err && (err.errMsg || err.message)) || ''
        console.error('[callFunction fail]', name, action, raw || '(无 errMsg)', err)
        if (!silent) {
          uni.showToast({
            title: raw ? '调用失败：' + raw.slice(0, 40) : '网络异常，请检查云函数是否已上传',
            icon: 'none',
            duration: 4000
          })
        }
        reject({ code: -1, msg: raw || '网络异常' })
      }
    })
  })
}

/* ------- 业务接口封装 ------- */
export const userApi = (action, data, opt) => call('user-api', action, data, opt)
export const orderApi = (action, data, opt) => call('order-api', action, data, opt)
export const riderApi = (action, data, opt) => call('rider-api', action, data, opt)

/** 管理后台使用独立 token（避免和用户端登录态互相覆盖） */
export function adminCall(action, data = {}, opt = {}) {
  const { loading = false, silent = false } = opt
  if (loading) uni.showLoading({ title: '加载中', mask: true })
  return new Promise((resolve, reject) => {
    uniCloud.callFunction({
      name: 'admin-api',
      data: Object.assign({ action }, data, { token: getAdminToken() }),
      success: (res) => {
        if (loading) uni.hideLoading()
        const result = res.result || {}
        if (result.code === 0) return resolve(result.data)
        if (result.code === 401 || result.code === 403) {
          adminLogout()
          uni.showToast({ title: '请重新登录后台', icon: 'none' })
          setTimeout(() => uni.reLaunch({ url: '/pages/admin/login' }), 600)
        } else if (!silent) {
          uni.showToast({ title: result.msg || '操作失败', icon: 'none', duration: 2500 })
        }
        reject(result)
      },
      fail: (err) => {
        if (loading) uni.hideLoading()
        console.error('[adminCall fail]', action, err)
        if (!silent) uni.showToast({ title: '网络异常', icon: 'none' })
        reject({ code: -1, msg: '网络异常' })
      }
    })
  })
}
