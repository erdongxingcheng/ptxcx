<script>
import { getToken, getStoredUser } from './common/api.js'

export default {
  globalData: {
    user: null
  },
  onLaunch() {
    this.globalData.user = getStoredUser()
    // 微信小程序：首次进入静默检查登录态（token 存在即认为已登录，失效时统一跳登录页）
    if (!getToken()) {
      console.log('[App] 当前未登录，用户端下单前会引导登录')
    }
  }
}
</script>

<style>
/* ============ 全局基础样式（所有页面共用） ============ */
page {
  background: #f5f7fb;
  color: #1f2329;
  font-size: 28rpx;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", Arial, sans-serif;
}

.page {
  min-height: 100vh;
  padding: 24rpx 24rpx 60rpx;
  box-sizing: border-box;
}

.card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 4rpx 20rpx rgba(31, 35, 41, 0.04);
}

.row { display: flex; align-items: center; }
.col { display: flex; flex-direction: column; }
.between { display: flex; align-items: center; justify-content: space-between; }
.flex1 { flex: 1; }
.wrap { flex-wrap: wrap; }
.gap8 { gap: 8rpx; }
.gap12 { gap: 12rpx; }
.gap16 { gap: 16rpx; }
.mt8 { margin-top: 8rpx; }
.mt12 { margin-top: 12rpx; }
.mt16 { margin-top: 16rpx; }
.mt24 { margin-top: 24rpx; }
.mb12 { margin-bottom: 12rpx; }
.mb20 { margin-bottom: 20rpx; }

.title { font-size: 32rpx; font-weight: 600; }
.h1 { font-size: 44rpx; font-weight: 700; }
.muted { color: #8a94a6; font-size: 24rpx; }
.small { font-size: 24rpx; }
.bold { font-weight: 600; }
.price { color: #ff5a5f; font-weight: 700; }
.center { text-align: center; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.btn {
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 16rpx;
  text-align: center;
  font-size: 30rpx;
  font-weight: 500;
  background: #eef1f7;
  color: #1f2329;
  border: none;
  padding: 0 32rpx;
}
.btn::after { border: none; }
.btn-primary { background: #2b6cff; color: #fff; }
.btn-danger { background: #ffecec; color: #ff5a5f; }
.btn-ghost { background: #fff; color: #2b6cff; border: 1rpx solid #c9d8ff; }
.btn-sm { height: 64rpx; line-height: 64rpx; font-size: 26rpx; border-radius: 12rpx; padding: 0 24rpx; }
.btn-block { width: 100%; display: block; }
.btn[disabled] { opacity: 0.5; }

.tag {
  display: inline-block;
  padding: 4rpx 14rpx;
  border-radius: 8rpx;
  font-size: 22rpx;
  line-height: 32rpx;
  background: #eef1f7;
  color: #5b6472;
}
.tag-blue { background: #eaf1ff; color: #2b6cff; }
.tag-green { background: #e9f9ef; color: #16a34a; }
.tag-red { background: #ffecec; color: #ff5a5f; }
.tag-orange { background: #fff3e0; color: #f59e0b; }
.tag-gray { background: #f0f2f5; color: #8a94a6; }

.field {
  display: flex;
  align-items: center;
  padding: 24rpx 0;
  border-bottom: 1rpx solid #eef0f5;
}
.field:last-child { border-bottom: none; }
.field-label { width: 160rpx; color: #5b6472; font-size: 28rpx; }
.field-value { flex: 1; }
.input {
  width: 100%;
  height: 72rpx;
  background: #f7f8fa;
  border-radius: 12rpx;
  padding: 0 20rpx;
  box-sizing: border-box;
  font-size: 28rpx;
}
.textarea {
  width: 100%;
  min-height: 140rpx;
  background: #f7f8fa;
  border-radius: 12rpx;
  padding: 20rpx;
  box-sizing: border-box;
  font-size: 28rpx;
}
.divider { height: 1rpx; background: #eef0f5; margin: 20rpx 0; }

.empty {
  padding: 120rpx 0;
  text-align: center;
  color: #a8b0bf;
  font-size: 26rpx;
}

.chip {
  padding: 14rpx 26rpx;
  border-radius: 40rpx;
  background: #f4f6fa;
  color: #5b6472;
  font-size: 26rpx;
  border: 1rpx solid transparent;
}
.chip-active {
  background: #eaf1ff;
  color: #2b6cff;
  border-color: #2b6cff;
  font-weight: 500;
}

/* 状态色 */
.st-pending { color: #f59e0b; }
.st-doing { color: #2b6cff; }
.st-done { color: #16a34a; }
.st-cancel { color: #8a94a6; }

/* 管理后台（H5）表格 */
.table { width: 100%; border-collapse: collapse; font-size: 26rpx; }
.table th {
  text-align: left;
  padding: 20rpx 16rpx;
  color: #8a94a6;
  font-weight: 500;
  border-bottom: 1rpx solid #eef0f5;
  white-space: nowrap;
}
.table td {
  padding: 22rpx 16rpx;
  border-bottom: 1rpx solid #f2f4f8;
  color: #1f2329;
}
.table tr:last-child td { border-bottom: none; }
</style>
