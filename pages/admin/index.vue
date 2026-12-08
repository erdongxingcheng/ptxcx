<template>
  <view class="page">
    <admin-nav current="dashboard" />

    <view class="stats">
      <view class="stat-card">
        <view class="stat-label">今日订单</view>
        <view class="stat-num">{{ data.todayOrders }}</view>
        <view class="stat-sub">已完成 {{ data.todayDone }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">今日流水</view>
        <view class="stat-num">¥{{ data.todayAmount.toFixed(2) }}</view>
        <view class="stat-sub">累计 ¥{{ data.totalAmount.toFixed(2) }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">骑手在线</view>
        <view class="stat-num">{{ data.onlineRiders }}</view>
        <view class="stat-sub">认证 {{ data.totalRiders }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">待处理</view>
        <view class="stat-num">{{ data.pendingRider + data.pendingComplaint }}</view>
        <view class="stat-sub">骑手审 {{ data.pendingRider }} · 工单 {{ data.pendingComplaint }}</view>
      </view>
    </view>

    <view class="card">
      <view class="between mb12">
        <view class="title">最近 7 天订单量</view>
        <text class="muted small">总计 {{ trendTotal }} 单</text>
      </view>
      <view class="chart">
        <view class="bar-wrap" v-for="(d, i) in data.trend" :key="i">
          <view class="bar-value">{{ d.value }}</view>
          <view class="bar" :style="{ height: barHeight(d.value) }"></view>
          <view class="bar-label">{{ d.label }}</view>
        </view>
      </view>
    </view>

    <view class="card">
      <view class="title mb12">快捷入口</view>
      <view class="quick">
        <view class="quick-item" @click="go('/pages/admin/orders')">
          <view class="quick-icon">📋</view><view class="small">订单管理</view>
        </view>
        <view class="quick-item" @click="go('/pages/admin/riders')">
          <view class="quick-icon">🛵</view><view class="small">骑手审核</view>
          <view class="dot-badge" v-if="data.pendingRider">{{ data.pendingRider }}</view>
        </view>
        <view class="quick-item" @click="go('/pages/admin/config')">
          <view class="quick-icon">⚙️</view><view class="small">计价配置</view>
        </view>
        <view class="quick-item" @click="go('/pages/admin/complaints')">
          <view class="quick-icon">⚠️</view><view class="small">售后工单</view>
          <view class="dot-badge" v-if="data.pendingComplaint">{{ data.pendingComplaint }}</view>
        </view>
      </view>
    </view>

    <view class="card explain">
      <view class="bold mb8">系统说明（答辩要点）</view>
      <view class="muted">· 派单围栏、抢单二次校验、下单距离校验全部在云函数执行</view>
      <view class="muted mt8">· 后台可修改接单半径、最大配送里程、起步价、里程单价、加急费，无需改代码</view>
      <view class="muted mt8">· 骑手位置由骑手端每 30 秒上报，超过 5 分钟未上报视为失联</view>
      <view class="muted mt8">· 超过 10 分钟无人接单的订单会写入操作日志（当前 {{ data.timeoutLogs }} 条），不自动扩半径</view>
    </view>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'

export default {
  data() {
    return {
      data: {
        todayOrders: 0, todayDone: 0, todayAmount: 0, totalAmount: 0,
        onlineRiders: 0, totalRiders: 0, pendingRider: 0, pendingComplaint: 0,
        timeoutLogs: 0, trend: []
      },
      timer: null
    }
  },
  computed: {
    trendTotal() {
      return this.data.trend.reduce((s, d) => s + d.value, 0)
    },
    maxTrend() {
      return Math.max(1, ...this.data.trend.map((d) => d.value))
    }
  },
  onShow() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
    this.load()
    this.timer = setInterval(() => this.load(true), 15000)
  },
  onHide() {
    this.clear()
  },
  onUnload() {
    this.clear()
  },
  methods: {
    clear() {
      if (this.timer) clearInterval(this.timer)
      this.timer = null
    },
    barHeight(v) {
      return Math.max(6, Math.round((v / this.maxTrend) * 180)) + 'rpx'
    },
    async load(silent) {
      try {
        const res = await adminCall('dashboard', {}, { silent: true })
        this.data = res
      } catch (e) {}
    },
    go(url) {
      uni.redirectTo({ url })
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.stats { display: flex; flex-wrap: wrap; gap: 16rpx; margin-bottom: 4rpx; }
.stat-card {
  flex: 1; min-width: 200rpx; background: #fff; border-radius: 16rpx;
  padding: 24rpx; box-shadow: 0 4rpx 18rpx rgba(31, 35, 41, 0.04);
}
.stat-label { font-size: 24rpx; color: #8a94a6; }
.stat-num { font-size: 44rpx; font-weight: 700; margin: 8rpx 0 4rpx; }
.stat-sub { font-size: 22rpx; color: #a8b0bf; }
.chart { display: flex; align-items: flex-end; gap: 12rpx; height: 260rpx; padding-top: 20rpx; }
.bar-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; }
.bar { width: 40rpx; background: linear-gradient(180deg, #5b93ff, #2b6cff); border-radius: 8rpx 8rpx 4rpx 4rpx; }
.bar-value { font-size: 20rpx; color: #8a94a6; margin-bottom: 6rpx; }
.bar-label { font-size: 20rpx; color: #a8b0bf; margin-top: 8rpx; }
.quick { display: flex; gap: 16rpx; }
.quick-item {
  flex: 1; background: #f8faff; border-radius: 14rpx; padding: 22rpx 8rpx;
  text-align: center; position: relative;
}
.quick-icon { font-size: 38rpx; margin-bottom: 6rpx; }
.dot-badge {
  position: absolute; top: 10rpx; right: 16rpx; background: #ff5a5f; color: #fff;
  font-size: 18rpx; min-width: 28rpx; height: 28rpx; line-height: 28rpx;
  border-radius: 14rpx; text-align: center; padding: 0 6rpx;
}
.explain { background: #f8faff; }
</style>
