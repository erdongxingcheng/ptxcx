<template>
  <view class="page admin-login">
    <view class="box">
      <view class="center">
        <view class="logo">跑</view>
        <view class="h1 mt16">管理后台</view>
        <view class="muted mt8">课程设计原型 · 网页端（H5 编译）</view>
      </view>

      <view class="card mt24">
        <view class="field">
          <text class="field-label">账号</text>
          <input class="input flex1" v-model="account" placeholder="admin" />
        </view>
        <view class="field">
          <text class="field-label">密码</text>
          <input class="input flex1" v-model="password" password placeholder="admin123" />
        </view>
        <button class="btn btn-primary btn-block mt24" :loading="loading" @click="doLogin">登录</button>
      </view>

      <view class="muted center small mt16">默认账号：admin / admin123（仅课程原型使用）</view>
    </view>
  </view>
</template>

<script>
import { userApi, saveAdminLogin } from '@/common/api.js'

export default {
  data() {
    return { account: 'admin', password: 'admin123', loading: false }
  },
  onLoad() {
    // #ifdef H5
    uni.setNavigationBarTitle({ title: '同城跑腿 · 管理后台' })
    // #endif
  },
  methods: {
    async doLogin() {
      if (!this.account || !this.password) {
        return uni.showToast({ title: '请输入账号和密码', icon: 'none' })
      }
      this.loading = true
      try {
        const res = await userApi('adminLogin', {
          account: this.account, password: this.password
        }, { loading: true })
        saveAdminLogin(res.token, res.user)
        uni.reLaunch({ url: '/pages/admin/index' })
      } catch (e) {} finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.admin-login { display: flex; align-items: center; justify-content: center; min-height: 100vh; }
.box { width: 100%; max-width: 720rpx; }
.logo {
  width: 110rpx; height: 110rpx; line-height: 110rpx; text-align: center;
  background: #2b6cff; color: #fff; border-radius: 28rpx;
  font-size: 50rpx; font-weight: 700; margin: 0 auto;
}
</style>
