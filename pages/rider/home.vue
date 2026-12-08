<template>
  <view class="page rider-home">
    <view class="hero">
      <view class="between">
        <view>
          <view class="h1" style="font-size: 38rpx">{{ rider ? rider.name : '骑手工作台' }}</view>
          <view class="sub mt8" v-if="rider">{{ auditText }}</view>
          <view class="sub mt8" v-else>还没有骑手身份</view>
        </view>
        <view class="status-dot" :class="rider && rider.online ? 'on' : 'off'">
          {{ rider && rider.online ? '接单中' : '休息中' }}
        </view>
      </view>

      <view class="hero-stats">
        <view class="stat">
          <view class="stat-num">¥{{ rider ? rider.totalIncome.toFixed(2) : '0.00' }}</view>
          <view class="stat-label">累计收入</view>
        </view>
        <view class="stat">
          <view class="stat-num">{{ rider ? (rider.orderCount || 0) : 0 }}</view>
          <view class="stat-label">完成单量</view>
        </view>
        <view class="stat">
          <view class="stat-num">{{ rider ? rider.rating : '-' }}</view>
          <view class="stat-label">评分</view>
        </view>
      </view>
    </view>

    <!-- 未注册 / 审核中 -->
    <view class="card" v-if="!rider">
      <view class="title mb12">你还不是骑手</view>
      <view class="muted mb20">提交姓名、身份证号、照片后等待后台审核（模拟）</view>
      <button class="btn btn-primary btn-block" @click="goRegister">去注册骑手</button>
    </view>

    <view class="card" v-else-if="rider.auditStatus === 'pending'">
      <view class="title mb12">资料审核中</view>
      <view class="muted">后台审核通过后即可上线接单。可用管理员账号（admin / admin123）在 Web 后台「骑手管理」中通过审核。</view>
    </view>

    <view class="card" v-else-if="rider.auditStatus === 'rejected'">
      <view class="title mb12" style="color: #ff5a5f">审核未通过</view>
      <view class="muted">{{ rider.auditRemark || '资料不符合要求，请重新提交' }}</view>
      <button class="btn btn-ghost btn-block mt16" @click="goRegister">重新提交资料</button>
    </view>

    <!-- 已审核：接单开关 -->
    <block v-else>
      <view class="card">
        <view class="between">
          <view>
            <view class="title">{{ rider.online ? '正在接单' : '已休息' }}</view>
            <view class="muted mt8">{{ rider.online ? '系统会向你推送半径内的订单' : '打开开关开始接收订单' }}</view>
          </view>
          <switch :checked="rider.online" color="#22c55e" @change="onToggle" />
        </view>

        <view class="divider"></view>

        <view class="between">
          <view>
            <view class="bold">当前定位</view>
            <view class="muted mt8" v-if="lat">{{ lat.toFixed(5) }}, {{ lng.toFixed(5) }}</view>
            <view class="muted mt8" v-else>尚未上报位置</view>
          </view>
          <button class="btn btn-sm btn-ghost" @click="reportNow">立即上报</button>
        </view>
        <view class="muted small mt12">
          上线后每 30 秒自动上报一次位置；超过 5 分钟未上报会被判定失联，系统不再派单
        </view>
        <view class="warn-box mt12" v-if="stale">定位已失效，请点击「立即上报」</view>
      </view>

      <!-- 接单半径 -->
      <view class="card">
        <view class="between">
          <view>
            <view class="title">我的接单半径</view>
            <view class="muted mt8">平台上限 {{ config.defaultRadius }} km，超出部分按平台值生效</view>
          </view>
          <view class="bold" style="color: #2b6cff">{{ radius }} km</view>
        </view>
        <slider
          class="mt16"
          :value="radius"
          :min="1"
          :max="10"
          :step="1"
          activeColor="#2b6cff"
          show-value
          @change="onRadiusChange"
        />
        <view class="row gap12 mt12">
          <button class="btn btn-sm btn-ghost flex1" @click="saveRadius">保存半径</button>
          <button class="btn btn-sm btn-ghost flex1" @click="goHall">进入订单大厅</button>
        </view>
      </view>

      <!-- 进行中订单 -->
      <view class="card">
        <view class="between mb12">
          <view class="title">我的配送</view>
          <text class="muted small">{{ doingOrders.length }} 单进行中</text>
        </view>
        <view v-for="o in doingOrders" :key="o._id" class="order-row" @click="goOrder(o._id)">
          <view class="flex1">
            <view class="bold small">{{ o.pickup.name }} → {{ o.delivery.name }}</view>
            <view class="muted mt8">{{ statusText(o.status) }} · ¥{{ o.fee.total.toFixed(2) }}</view>
          </view>
          <text class="arrow">›</text>
        </view>
        <view class="empty" v-if="!doingOrders.length" style="padding: 40rpx 0">暂无进行中的配送</view>
      </view>

      <view class="card">
        <view class="menu" @click="goWallet">
          <text class="menu-icon">💰</text>
          <text class="flex1">骑手钱包</text>
          <text class="muted small">余额 ¥{{ rider.balance.toFixed(2) }}</text>
          <text class="arrow">›</text>
        </view>
        <view class="menu" @click="goHall">
          <text class="menu-icon">📋</text>
          <text class="flex1">订单大厅（半径内派单）</text>
          <text class="arrow">›</text>
        </view>
      </view>
    </block>
  </view>
</template>

<script>
import { riderApi } from '@/common/api.js'
import { getLocation, statusText, fromNow } from '@/common/util.js'

export default {
  data() {
    return {
      rider: null,
      config: { defaultRadius: 3, maxDistance: 10, urgentFee: 3 },
      radius: 3,
      lat: 0,
      lng: 0,
      doingOrders: [],
      timer: null,
      orderTimer: null,
      lastOrderCount: null,
      stale: false
    }
  },
  computed: {
    auditText() {
      if (!this.rider) return ''
      if (this.rider.auditStatus === 'pending') return '资料审核中'
      if (this.rider.auditStatus === 'rejected') return '审核未通过'
      return this.rider.online ? '在线接单中' : '休息中'
    }
  },
  onShow() {
    this.load()
  },
  onHide() {
    this.stopTimer()
  },
  onUnload() {
    this.stopTimer()
  },
  methods: {
    statusText,
    async load() {
      try {
        const st = await riderApi('status', {}, { silent: true })
        this.rider = st.rider
        this.config = st.config
        this.radius = st.rider ? st.rider.radius : st.effectiveRadius
        if (st.rider) {
          this.lat = st.rider.lat || 0
          this.lng = st.rider.lng || 0
          this.stale = !st.rider.locationUpdatedAt || (Date.now() - st.rider.locationUpdatedAt > 5 * 60 * 1000)
        }
        if (st.isRider) this.loadDoing()
        if (st.rider && st.rider.online) {
          this.reportNow(true)
          this.startTimer()
        } else {
          this.stopTimer()
        }
      } catch (e) {}
    },
    async loadDoing() {
      try {
        const res = await riderApi('myOrders', { stage: 'doing' }, { silent: true })
        this.doingOrders = res.list || []
      } catch (e) {}
    },
    startTimer() {
      this.stopTimer()
      // 30 秒上报一次位置（模拟实时定位）
      this.timer = setInterval(() => this.reportNow(true), 30000)
      // 30 秒检查一次新订单，用页面弹窗模拟推送通知
      this.orderTimer = setInterval(() => this.checkNewOrders(), 30000)
    },
    stopTimer() {
      if (this.timer) clearInterval(this.timer)
      if (this.orderTimer) clearInterval(this.orderTimer)
      this.timer = null
      this.orderTimer = null
      this.lastOrderCount = null
    },
    async checkNewOrders() {
      try {
        const res = await riderApi('hall', {}, { silent: true })
        const n = res.total || 0
        if (this.lastOrderCount !== null && n > this.lastOrderCount) {
          uni.showModal({
            title: '新订单提醒',
            content: `你半径 ${res.radius} km 内有 ${n} 个待接订单，快去抢单！`,
            confirmText: '去抢单',
            success: (r) => { if (r.confirm) this.goHall() }
          })
        }
        this.lastOrderCount = n
      } catch (e) {
        // 休息 / 定位失效时不打扰
      }
    },
    async reportNow(silent = false) {
      const loc = await getLocation()
      this.lat = loc.lat
      this.lng = loc.lng
      try {
        await riderApi('reportLocation', { lat: loc.lat, lng: loc.lng }, { silent: true })
        this.stale = false
        if (!silent) uni.showToast({ title: loc.isDemo ? '已上报（演示定位）' : '位置已上报', icon: 'none' })
        if (loc.isDemo && !silent) {
          console.log('[rider] 使用演示定位：', loc)
        }
      } catch (e) {
        if (!silent) uni.showToast({ title: '上报失败', icon: 'none' })
      }
    },
    async onToggle(e) {
      const online = e.detail.value
      if (online) {
        const loc = await getLocation()
        try {
          await riderApi('toggleOnline', { online: true, lat: loc.lat, lng: loc.lng }, { loading: true })
          uni.showToast({ title: loc.isDemo ? '已上线（演示定位）' : '已上线接单', icon: 'none' })
          this.startTimer()
          this.load()
        } catch (err) {
          this.load()
        }
      } else {
        try {
          await riderApi('toggleOnline', { online: false }, { loading: true })
          this.stopTimer()
          uni.showToast({ title: '已休息', icon: 'none' })
          this.load()
        } catch (err) {
          this.load()
        }
      }
    },
    onRadiusChange(e) {
      this.radius = e.detail.value
    },
    async saveRadius() {
      try {
        const res = await riderApi('setRadius', { radius: this.radius }, { loading: true })
        this.radius = res.radius
        uni.showToast({ title: res.tip || `接单半径已设为 ${res.radius} km`, icon: 'none' })
        this.load()
      } catch (e) {}
    },
    goRegister() {
      uni.navigateTo({ url: '/pages/rider/register' })
    },
    goHall() {
      uni.navigateTo({ url: '/pages/rider/hall' })
    },
    goWallet() {
      uni.navigateTo({ url: '/pages/rider/wallet' })
    },
    goOrder(id) {
      uni.navigateTo({ url: `/pages/rider/order?id=${id}` })
    }
  }
}
</script>

<style scoped>
.rider-home { padding-top: 0; }
.hero {
  margin: 0 -24rpx 20rpx; padding: 40rpx 40rpx 32rpx;
  background: linear-gradient(150deg, #1b4fd8, #2b6cff);
  color: #fff;
}
.hero .h1 { color: #fff; }
.sub { font-size: 24rpx; opacity: 0.85; }
.status-dot {
  padding: 10rpx 24rpx; border-radius: 40rpx; font-size: 24rpx;
  background: rgba(255, 255, 255, 0.2);
}
.status-dot.on { background: #22c55e; color: #fff; }
.hero-stats {
  display: flex; margin-top: 32rpx;
  background: rgba(255, 255, 255, 0.14); border-radius: 16rpx; padding: 24rpx 0;
}
.stat { flex: 1; text-align: center; }
.stat-num { font-size: 34rpx; font-weight: 700; }
.stat-label { font-size: 22rpx; opacity: 0.85; margin-top: 4rpx; }
.order-row {
  display: flex; align-items: center; padding: 20rpx 0;
  border-bottom: 1rpx solid #f2f4f8;
}
.order-row:last-child { border-bottom: none; }
.menu { display: flex; align-items: center; gap: 16rpx; padding: 26rpx 0; border-bottom: 1rpx solid #f2f4f8; }
.menu:last-child { border-bottom: none; }
.menu-icon { font-size: 34rpx; }
.arrow { color: #c0c6d2; font-size: 36rpx; }
.warn-box { background: #fff1f0; color: #e5484d; border-radius: 12rpx; padding: 16rpx; font-size: 24rpx; }
</style>
