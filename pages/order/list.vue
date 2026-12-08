<template>
  <view class="page list-page">
    <scroll-view class="tabs" scroll-x>
      <view class="tabs-inner">
        <view
          v-for="t in tabs"
          :key="t.key"
          class="tab"
          :class="{ active: tab === t.key }"
          @click="switchTab(t.key)"
        >
          {{ t.label }}
          <text class="badge" v-if="counts[t.key]">{{ counts[t.key] }}</text>
        </view>
      </view>
    </scroll-view>

    <view v-if="!logged" class="empty">
      登录后查看你的订单
      <view class="mt24"><button class="btn btn-primary btn-sm" @click="goLogin">去登录</button></view>
    </view>

    <view v-else>
      <view class="card" v-for="o in list" :key="o._id" @click="goDetail(o._id)">
        <view class="between">
          <view class="row gap8">
            <text class="tag tag-blue">{{ typeText(o.type) }}</text>
            <text class="tag" v-if="o.urgent">加急</text>
            <text class="tag tag-red" v-if="o.complained">有投诉</text>
          </view>
          <text :class="statusClass(o.status)" class="bold">{{ statusText(o.status) }}</text>
        </view>

        <view class="route mt16">
          <view class="row gap12">
            <view class="dot dot-start"></view>
            <text class="ellipsis flex1">{{ o.pickup.name }}</text>
          </view>
          <view class="line"></view>
          <view class="row gap12">
            <view class="dot dot-end"></view>
            <text class="ellipsis flex1">{{ o.delivery.name }}</text>
          </view>
        </view>

        <view class="divider"></view>
        <view class="between">
          <view class="muted small">
            {{ formatTime(o.createdAt) }} · {{ o.distance }} km
            <text v-if="o.riderName"> · 骑手 {{ o.riderName }}</text>
          </view>
          <view class="row gap12">
            <text class="price">¥{{ o.fee.total.toFixed(2) }}</text>
          </view>
        </view>

        <view class="row gap12 mt16" style="justify-content: flex-end" v-if="showActions(o)">
          <button
            v-if="o.status === 'pending_pay'"
            class="btn btn-sm btn-danger"
            @click.stop="cancel(o)"
          >取消订单</button>
          <button
            v-if="o.status === 'pending_pay'"
            class="btn btn-sm btn-primary"
            @click.stop="goPay(o._id)"
          >去支付</button>
          <button
            v-if="o.status === 'pending'"
            class="btn btn-sm btn-ghost"
            @click.stop="cancel(o)"
          >取消订单</button>
          <button
            v-if="o.status === 'completed' && !o.review"
            class="btn btn-sm btn-primary"
            @click.stop="goReview(o._id)"
          >去评价</button>
          <button
            v-if="canComplain(o)"
            class="btn btn-sm btn-ghost"
            @click.stop="goComplaint(o._id)"
          >投诉</button>
        </view>
      </view>

      <view class="empty" v-if="!list.length && loaded">暂无{{ currentLabel }}订单</view>
    </view>
  </view>
</template>

<script>
import { orderApi, getToken } from '@/common/api.js'
import { statusText, statusClass, typeText, formatTime, confirm } from '@/common/util.js'

export default {
  data() {
    return {
      tabs: [
        { key: 'pending', label: '待接单' },
        { key: 'delivering', label: '配送中' },
        { key: 'completed', label: '已完成' },
        { key: 'cancelled', label: '已取消' },
        { key: 'complaint', label: '投诉订单' }
      ],
      tab: 'pending',
      list: [],
      counts: {},
      loaded: false,
      logged: false,
      timer: null
    }
  },
  computed: {
    currentLabel() {
      const t = this.tabs.find((x) => x.key === this.tab)
      return t ? t.label : ''
    }
  },
  onShow() {
    this.logged = !!getToken()
    // 从「我的 - 投诉记录」跳转过来时，直接定位到投诉分类
    const preset = uni.getStorageSync('order_tab')
    if (preset) {
      this.tab = preset
      uni.removeStorageSync('order_tab')
    }
    if (this.logged) {
      this.load()
      this.startPolling()
    } else {
      this.list = []
    }
  },
  onHide() {
    this.stopPolling()
  },
  onUnload() {
    this.stopPolling()
  },
  methods: {
    statusText, statusClass, typeText, formatTime,
    switchTab(key) {
      this.tab = key
      this.load()
    },
    async load() {
      try {
        const res = await orderApi('list', { tab: this.tab }, { silent: true })
        this.list = res.list || []
        this.counts = res.counts || {}
        this.loaded = true
      } catch (e) {
        this.loaded = true
      }
    },
    /** 配送中的订单每 8 秒刷新一次，模拟实时状态 */
    startPolling() {
      this.stopPolling()
      this.timer = setInterval(() => {
        if (this.tab === 'delivering' || this.tab === 'pending') this.load()
      }, 8000)
    },
    stopPolling() {
      if (this.timer) clearInterval(this.timer)
      this.timer = null
    },
    showActions(o) {
      return ['pending_pay', 'pending', 'completed'].includes(o.status)
    },
    canComplain(o) {
      return !o.complained && ['accepted', 'picked', 'completed'].includes(o.status)
    },
    goDetail(id) {
      uni.navigateTo({ url: `/pages/order/detail?id=${id}` })
    },
    goPay(id) {
      uni.navigateTo({ url: `/pages/order/pay?id=${id}` })
    },
    goReview(id) {
      uni.navigateTo({ url: `/pages/order/review?id=${id}` })
    },
    goComplaint(id) {
      uni.navigateTo({ url: `/pages/complaint/create?id=${id}` })
    },
    async cancel(o) {
      const ok = await confirm('确定取消该订单吗？')
      if (!ok) return
      try {
        await orderApi('cancel', { orderId: o._id, reason: '用户取消' }, { loading: true })
        uni.showToast({ title: '已取消', icon: 'none' })
        this.load()
      } catch (e) {}
    },
    goLogin() {
      uni.navigateTo({ url: '/pages/login/login' })
    }
  }
}
</script>

<style scoped>
.list-page { padding-top: 0; }
.tabs {
  position: sticky; top: 0; z-index: 10;
  background: #fff; margin: 0 -24rpx 20rpx; padding: 0 24rpx;
  white-space: nowrap;
}
.tabs-inner { display: flex; }
.tab {
  padding: 26rpx 24rpx; font-size: 28rpx; color: #5b6472;
  position: relative; white-space: nowrap;
}
.tab.active { color: #2b6cff; font-weight: 600; }
.tab.active::after {
  content: ''; position: absolute; left: 50%; bottom: 8rpx;
  transform: translateX(-50%); width: 44rpx; height: 6rpx;
  background: #2b6cff; border-radius: 6rpx;
}
.badge {
  font-size: 20rpx; background: #ff5a5f; color: #fff;
  border-radius: 20rpx; padding: 0 8rpx; margin-left: 4rpx;
}
.route { background: #f8faff; border-radius: 14rpx; padding: 20rpx; }
.dot { width: 14rpx; height: 14rpx; border-radius: 50%; flex-shrink: 0; }
.dot-start { background: #2b6cff; }
.dot-end { background: #ff5a5f; }
.line { height: 24rpx; margin-left: 6rpx; border-left: 2rpx dashed #d9dfea; }
</style>
