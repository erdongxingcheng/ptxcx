<template>
  <view class="page pay">
    <view class="card center pay-card">
      <view class="muted">待支付金额</view>
      <view class="amount">¥{{ order ? order.fee.total.toFixed(2) : '0.00' }}</view>
      <view class="muted mt8">{{ order ? order.orderNo : '' }}</view>
    </view>

    <view class="card" v-if="order">
      <view class="between small"><text class="muted">订单类型</text><text>{{ typeText(order.type) }}</text></view>
      <view class="between small mt16"><text class="muted">取件</text><text class="ellipsis" style="max-width: 420rpx">{{ order.pickup.name }}</text></view>
      <view class="between small mt16"><text class="muted">收货</text><text class="ellipsis" style="max-width: 420rpx">{{ order.delivery.name }}</text></view>
      <view class="between small mt16"><text class="muted">配送距离</text><text>{{ order.distance }} km</text></view>
      <view class="divider"></view>
      <view class="between small"><text class="muted">起步价</text><text>¥{{ order.fee.start.toFixed(2) }}</text></view>
      <view class="between small mt12"><text class="muted">里程加价</text><text>¥{{ order.fee.distance.toFixed(2) }}</text></view>
      <view class="between small mt12" v-if="order.fee.urgent"><text class="muted">加急费</text><text>¥{{ order.fee.urgent.toFixed(2) }}</text></view>
    </view>

    <view class="card">
      <view class="between">
        <view class="row gap12">
          <view class="pay-icon">💳</view>
          <view>
            <view class="bold">模拟支付</view>
            <view class="muted mt8">课程原型，不接入真实微信支付</view>
          </view>
        </view>
        <view class="radio"></view>
      </view>
    </view>

    <button class="btn btn-primary btn-block mt24" :loading="paying" @click="doPay">
      确认支付 ¥{{ order ? order.fee.total.toFixed(2) : '0.00' }}
    </button>
    <view class="muted center mt16">点击支付即视为支付成功，订单进入抢单池</view>

    <view class="center mt24">
      <text class="muted" @click="cancelOrder">放弃支付</text>
    </view>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'
import { typeText } from '@/common/util.js'

export default {
  data() {
    return { id: '', order: null, paying: false }
  },
  onLoad(options) {
    this.id = options.id
    this.load()
  },
  methods: {
    typeText,
    async load() {
      try {
        const res = await orderApi('detail', { orderId: this.id }, { silent: true })
        this.order = res.order
      } catch (e) {
        uni.showToast({ title: '订单不存在', icon: 'none' })
      }
    },
    async doPay() {
      if (this.paying) return
      this.paying = true
      try {
        await orderApi('pay', { orderId: this.id }, { loading: true })
        uni.showToast({ title: '支付成功（模拟）', icon: 'success' })
        setTimeout(() => {
          uni.redirectTo({ url: `/pages/order/detail?id=${this.id}` })
        }, 700)
      } catch (e) {} finally {
        this.paying = false
      }
    },
    async cancelOrder() {
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: '提示', content: '放弃支付将取消该订单，确定吗？',
          success: (r) => resolve(r.confirm)
        })
      })
      if (!ok) return
      try {
        await orderApi('cancel', { orderId: this.id, reason: '未支付取消' }, { loading: true })
        uni.switchTab({ url: '/pages/order/list' })
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.pay-card { padding: 50rpx 28rpx; }
.amount { font-size: 72rpx; font-weight: 700; color: #1f2329; margin: 16rpx 0; }
.pay-icon { font-size: 40rpx; }
.radio {
  width: 36rpx; height: 36rpx; border-radius: 50%;
  border: 4rpx solid #2b6cff; position: relative;
}
.radio::after {
  content: ''; position: absolute; left: 6rpx; top: 6rpx;
  width: 24rpx; height: 24rpx; border-radius: 50%; background: #2b6cff;
}
</style>
