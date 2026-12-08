<template>
  <view class="page login-page">
    <view class="hero">
      <view class="logo">跑</view>
      <view class="h1 mt16">同城跑腿</view>
      <view class="muted mt8">课程设计原型 · 模拟微信授权登录</view>
    </view>

    <view class="card">
      <view class="field">
        <text class="field-label">手机号</text>
        <input
          class="input flex1"
          v-model="phone"
          type="number"
          maxlength="11"
          placeholder="请输入手机号（账号唯一标识）"
        />
      </view>
      <view class="field">
        <text class="field-label">验证码</text>
        <input class="input flex1" v-model="code" maxlength="4" placeholder="演示环境固定 1234" />
        <view class="btn btn-sm btn-ghost ml12" @click="fillCode">获取</view>
      </view>

      <button class="btn btn-primary btn-block mt24" :loading="loading" @click="doLogin">
        模拟微信一键授权登录
      </button>

      <view class="muted center mt16">
        同一手机号在 H5 / 小程序共用一份订单与余额
      </view>
    </view>

    <view class="card tips">
      <view class="bold mb12">测试账号</view>
      <view class="muted">用户端：13800000001 / 13800000002（余额 100 / 58.5）</view>
      <view class="muted mt8">骑手端：13900000001（王强，已审核）、13900000002（刘明，待审核）</view>
      <view class="muted mt8">管理后台：admin / admin123</view>
    </view>

    <!-- #ifdef H5 -->
    <view class="center mt24">
      <text class="muted" @click="goAdmin">进入 Web 管理后台 →</text>
    </view>
    <!-- #endif -->
  </view>
</template>

<script>
import { userApi, saveLogin, getToken } from '@/common/api.js'

export default {
  data() {
    return {
      phone: '',
      code: '',
      loading: false
    }
  },
  onLoad() {
    if (getToken()) {
      const u = uni.getStorageSync('pt_user')
      if (u && u.phone) this.phone = u.phone
    }
  },
  methods: {
    fillCode() {
      this.code = '1234'
      uni.showToast({ title: '演示验证码：1234', icon: 'none' })
    },
    async doLogin() {
      if (!/^1[3-9]\d{9}$/.test(this.phone)) {
        return uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
      }
      // 原型不做真实短信，验证码留空或填 1234 都放行
      if (this.code && this.code !== '1234') {
        return uni.showToast({ title: '演示环境验证码固定为 1234', icon: 'none' })
      }
      this.loading = true
      try {
        const data = await userApi('login', { phone: this.phone }, { silent: false })
        saveLogin(data)
        uni.showToast({ title: '登录成功', icon: 'success' })
        setTimeout(() => {
          const pages = getCurrentPages()
          if (pages.length > 1) uni.navigateBack()
          else uni.switchTab({ url: '/pages/index/index' })
        }, 600)
      } catch (e) {
        // 错误提示已在 api 层统一处理
      } finally {
        this.loading = false
      }
    },
    goAdmin() {
      uni.navigateTo({ url: '/pages/admin/login' })
    }
  }
}
</script>

<style scoped>
.login-page { padding-top: 60rpx; }
.hero { text-align: center; padding: 40rpx 0 48rpx; }
.logo {
  width: 120rpx; height: 120rpx; line-height: 120rpx;
  border-radius: 32rpx; background: #2b6cff; color: #fff;
  font-size: 56rpx; font-weight: 700; margin: 0 auto;
  box-shadow: 0 12rpx 30rpx rgba(43, 108, 255, 0.3);
}
.ml12 { margin-left: 12rpx; }
.tips { background: #fffdf5; }
</style>
