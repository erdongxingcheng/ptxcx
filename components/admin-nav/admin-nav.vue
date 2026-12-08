<template>
  <view class="admin-nav">
    <view class="brand">
      <text class="logo">跑</text>
      <text class="brand-text">同城跑腿 · 管理后台</text>
    </view>
    <view class="links">
      <text
        v-for="m in menus"
        :key="m.key"
        class="link"
        :class="{ active: current === m.key }"
        @click="go(m)"
      >{{ m.label }}</text>
    </view>
    <text class="logout" @click="doLogout">退出</text>
  </view>
</template>

<script>
import { adminLogout } from '@/common/api.js'

export default {
  props: {
    current: { type: String, default: 'dashboard' }
  },
  data() {
    return {
      menus: [
        { key: 'dashboard', label: '数据看板', url: '/pages/admin/index' },
        { key: 'orders', label: '订单管理', url: '/pages/admin/orders' },
        { key: 'riders', label: '骑手管理', url: '/pages/admin/riders' },
        { key: 'users', label: '用户管理', url: '/pages/admin/users' },
        { key: 'config', label: '区域/计价', url: '/pages/admin/config' },
        { key: 'complaints', label: '售后工单', url: '/pages/admin/complaints' }
      ]
    }
  },
  methods: {
    go(m) {
      if (m.key === this.current) return
      uni.redirectTo({ url: m.url })
    },
    doLogout() {
      adminLogout()
      uni.reLaunch({ url: '/pages/admin/login' })
    }
  }
}
</script>

<style scoped>
.admin-nav {
  display: flex; align-items: center; gap: 16rpx;
  background: #fff; padding: 20rpx 24rpx;
  border-bottom: 1rpx solid #eef0f5;
  margin: 0 -24rpx 24rpx;
}
.brand { display: flex; align-items: center; gap: 10rpx; margin-right: 20rpx; }
.logo {
  width: 44rpx; height: 44rpx; line-height: 44rpx; text-align: center;
  background: #2b6cff; color: #fff; border-radius: 10rpx; font-size: 24rpx; font-weight: 700;
}
.brand-text { font-size: 26rpx; font-weight: 600; white-space: nowrap; }
.links { flex: 1; display: flex; gap: 8rpx; overflow-x: auto; }
.link {
  padding: 12rpx 18rpx; border-radius: 10rpx; font-size: 26rpx;
  color: #5b6472; white-space: nowrap;
}
.link.active { background: #eaf1ff; color: #2b6cff; font-weight: 600; }
.logout { font-size: 24rpx; color: #8a94a6; white-space: nowrap; }
</style>
