<template>
  <view class="page home">
    <!-- 顶部 -->
    <view class="header">
      <view class="between">
        <view>
          <view class="city">📍 {{ cityLabel }}</view>
          <view class="h1 mt8">{{ greeting }}</view>
          <view class="header-sub">{{ user ? user.nickname + '，今天想送点什么？' : '登录后即可下单' }}</view>
        </view>
        <view class="avatar" @click="goMine">{{ avatarText }}</view>
      </view>
    </view>

    <!-- 两个下单入口 -->
    <view class="entries">
      <view class="entry entry-send" @click="goCreate('send')">
        <view class="entry-icon">📦</view>
        <view class="entry-title">帮我送</view>
        <view class="entry-desc">文件 / 鲜花 / 钥匙，同城即送</view>
      </view>
      <view class="entry entry-buy" @click="goCreate('buy')">
        <view class="entry-icon">🛒</view>
        <view class="entry-title">帮我买</view>
        <view class="entry-desc">代买餐饮 / 药品 / 日用品</view>
      </view>
    </view>

    <!-- 进行中订单 -->
    <view class="card" v-if="doingOrder">
      <view class="between">
        <view class="title">进行中的订单</view>
        <text class="tag tag-blue">{{ statusText(doingOrder.status) }}</text>
      </view>
      <view class="mt16 between" @click="goDetail(doingOrder._id)">
        <view class="flex1">
          <view class="bold">{{ doingOrder.pickup.name }} → {{ doingOrder.delivery.name }}</view>
          <view class="muted mt8">骑手：{{ doingOrder.riderName || '等待接单' }} · {{ doingOrder.distance }} km</view>
        </view>
        <text class="arrow">›</text>
      </view>
    </view>

    <!-- 数据/入口 -->
    <view class="card">
      <view class="between mb12">
        <view class="title">我的服务</view>
      </view>
      <view class="grid">
        <view class="grid-item" @click="goOrders">
          <view class="grid-icon">🧾</view>
          <view class="small">全部订单</view>
          <view class="muted">{{ counts.pending || 0 }} 单待接单</view>
        </view>
        <view class="grid-item" @click="goRider">
          <view class="grid-icon">🛵</view>
          <view class="small">骑手中心</view>
          <view class="muted">{{ riderText }}</view>
        </view>
        <view class="grid-item" @click="goMine">
          <view class="grid-icon">💰</view>
          <view class="small">我的余额</view>
          <view class="muted">¥ {{ user ? user.balance : '0.00' }}</view>
        </view>
      </view>
    </view>

    <!-- 平台配置说明（答辩用：展示后端配置已生效） -->
    <view class="card notice">
      <view class="bold mb12">平台规则（后台可配置）</view>
      <view class="muted">· 接单半径 {{ config.defaultRadius }} km 内就近派单</view>
      <view class="muted mt8">· 单笔最大配送里程 {{ config.maxDistance }} km</view>
      <view class="muted mt8">· 起步价 ¥{{ config.startFee }}（含 {{ config.includeKm }} km），超出 ¥{{ config.pricePerKm }}/km，加急 +¥{{ config.urgentFee }}</view>
    </view>

    <!-- 管理后台入口：仅在 H5 编译时显示（小程序端不展示，避免审核问题） -->
    <!-- #ifdef H5 -->
    <view class="card admin-entry" @click="goAdmin">
      <view class="between">
        <view>
          <view class="bold">Web 管理后台</view>
          <view class="muted mt8">用户 / 骑手 / 订单 / 计价 / 工单 / 看板</view>
        </view>
        <text class="arrow">›</text>
      </view>
    </view>
    <!-- #endif -->

    <!-- 未登录提示 -->
    <view class="login-bar" v-if="!user">
      <view class="flex1">
        <view class="bold">未登录</view>
        <view class="muted">登录后才能下单和查看订单</view>
      </view>
      <button class="btn btn-primary btn-sm" @click="goLogin">去登录</button>
    </view>
  </view>
</template>

<script>
import { userApi, orderApi, riderApi, getToken, getStoredUser } from '@/common/api.js'
import { statusText, formatTime, getLocation } from '@/common/util.js'

export default {
  data() {
    return {
      user: null,
      rider: null,
      doingOrder: null,
      counts: {},
      cityLabel: '定位中…',
      config: {
        defaultRadius: 3, maxDistance: 10, startFee: 5,
        includeKm: 2, pricePerKm: 1.5, urgentFee: 3
      }
    }
  },
  computed: {
    greeting() {
      const h = new Date().getHours()
      if (h < 6) return '夜深了'
      if (h < 11) return '早上好'
      if (h < 14) return '中午好'
      if (h < 18) return '下午好'
      return '晚上好'
    },
    avatarText() {
      return this.user ? (this.user.nickname || 'U').slice(0, 1) : '登'
    },
    riderText() {
      if (!this.rider) return '未注册'
      if (this.rider.auditStatus === 'pending') return '审核中'
      if (this.rider.auditStatus === 'rejected') return '未通过'
      return this.rider.online ? '接单中' : '休息中'
    }
  },
  onShow() {
    this.load()
    this.locateCity()
  },
  methods: {
    statusText,
    /**
     * 显示当前所在位置：GPS 成功 → 调云函数逆地理拿省市区；失败 → 演示位置兜底
     * 结果缓存 10 分钟，避免每次切 tab 都调一次高德
     */
    async locateCity() {
      const cached = uni.getStorageSync('pt_city')
      if (cached && cached.label && Date.now() - (cached.ts || 0) < 10 * 60 * 1000) {
        this.cityLabel = cached.label
        return
      }
      const loc = await getLocation()
      if (loc.isDemo) {
        this.cityLabel = '演示位置 · 北京国贸'
        return
      }
      this.cityLabel = '已定位 · 获取地名中…'
      let label = ''
      try {
        const res = await orderApi('regeo', { lat: loc.lat, lng: loc.lng }, { silent: true })
        if (res && res.source === 'amap') {
          label = [res.city || res.province, res.district].filter(Boolean).join(' · ')
        }
      } catch (e) {}
      this.cityLabel = label || '已定位（未获取地名）'
      if (label) uni.setStorageSync('pt_city', { label, ts: Date.now() })
    },
    async load() {
      this.user = getStoredUser()
      if (!getToken()) {
        this.rider = null
        this.doingOrder = null
        return
      }
      try {
        const data = await userApi('profile', {}, { silent: true })
        this.user = data.user
        this.rider = data.rider
        uni.setStorageSync('pt_user', data.user)
      } catch (e) {}

      try {
        const res = await orderApi('list', { tab: 'delivering' }, { silent: true })
        this.counts = res.counts || {}
        this.doingOrder = (res.list && res.list[0]) || null
      } catch (e) {}

      try {
        const st = await riderApi('status', {}, { silent: true })
        this.config = st.config
      } catch (e) {}
    },
    goCreate(type) {
      if (!getToken()) return this.goLogin()
      uni.navigateTo({ url: `/pages/order/create?type=${type}` })
    },
    goOrders() {
      uni.switchTab({ url: '/pages/order/list' })
    },
    goMine() {
      uni.switchTab({ url: '/pages/mine/index' })
    },
    goRider() {
      if (!this.user) return this.goLogin()
      if (!this.rider) return uni.navigateTo({ url: '/pages/rider/register' })
      uni.navigateTo({ url: '/pages/rider/home' })
    },
    goLogin() {
      uni.navigateTo({ url: '/pages/login/login' })
    },
    goDetail(id) {
      uni.navigateTo({ url: `/pages/order/detail?id=${id}` })
    },
    goAdmin() {
      uni.navigateTo({ url: '/pages/admin/login' })
    }
  }
}
</script>

<style scoped>
.home { padding-top: 0; }
.header {
  margin: 0 -24rpx 24rpx;
  padding: 40rpx 40rpx 90rpx;
  background: linear-gradient(160deg, #2b6cff 0%, #4b8bff 100%);
  color: #fff;
}
.city { font-size: 24rpx; opacity: 0.9; }
.header .h1 { color: #fff; }
.header-sub { font-size: 26rpx; opacity: 0.9; margin-top: 10rpx; }
.avatar {
  width: 88rpx; height: 88rpx; border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  text-align: center; line-height: 88rpx;
  color: #fff; font-size: 34rpx; font-weight: 600;
  border: 2rpx solid rgba(255, 255, 255, 0.5);
}
.entries {
  display: flex; gap: 20rpx;
  margin-top: -70rpx;
}
.entry {
  flex: 1; background: #fff; border-radius: 20rpx;
  padding: 28rpx; box-shadow: 0 8rpx 28rpx rgba(31, 35, 41, 0.08);
}
.entry-send { border-top: 6rpx solid #2b6cff; }
.entry-buy { border-top: 6rpx solid #ff9f1c; }
.entry-icon { font-size: 48rpx; }
.entry-title { font-size: 32rpx; font-weight: 600; margin-top: 12rpx; }
.entry-desc { font-size: 22rpx; color: #8a94a6; margin-top: 8rpx; line-height: 1.4; }
.grid { display: flex; }
.grid-item { flex: 1; text-align: center; padding: 12rpx 0; }
.grid-icon { font-size: 40rpx; margin-bottom: 8rpx; }
.arrow { color: #c0c6d2; font-size: 40rpx; }
.notice { background: #f8faff; }
.notice .muted { line-height: 1.6; }
.admin-entry { border: 1rpx dashed #c9d8ff; background: #fff; }
.login-bar {
  position: fixed; left: 24rpx; right: 24rpx; bottom: 40rpx;
  background: #fff; border-radius: 20rpx; padding: 24rpx 28rpx;
  display: flex; align-items: center; gap: 20rpx;
  box-shadow: 0 8rpx 30rpx rgba(31, 35, 41, 0.12);
}
</style>
