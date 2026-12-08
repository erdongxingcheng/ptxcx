<template>
  <view class="page create">
    <view class="card">
      <view class="between">
        <view class="h1">{{ type === 'buy' ? '帮我买' : '帮我送' }}</view>
        <text class="tag tag-blue">{{ type === 'buy' ? '代买代付' : '同城直送' }}</text>
      </view>
      <view class="muted mt8">
        {{ type === 'buy' ? '填写要购买的东西，骑手到店代买后送达' : '填写取件与收货地址，骑手上门取件送达' }}
      </view>
    </view>

    <!-- 地址 -->
    <view class="card">
      <view class="addr-line" @click="choosePlace('pickup')">
        <view class="dot dot-start"></view>
        <view class="flex1">
          <view class="small muted">{{ type === 'buy' ? '购买地点' : '取件地址' }}</view>
          <view class="bold mt8">{{ pickup ? pickup.name : '请选择' + (type === 'buy' ? '购买地点' : '取件地址') }}</view>
          <view class="muted mt8" v-if="pickup">{{ pickup.address }}</view>
        </view>
        <text class="arrow">›</text>
      </view>
      <view class="addr-divider"></view>
      <view class="addr-line" @click="choosePlace('delivery')">
        <view class="dot dot-end"></view>
        <view class="flex1">
          <view class="small muted">收货地址</view>
          <view class="bold mt8">{{ delivery ? delivery.name : '请选择收货地址' }}</view>
          <view class="muted mt8" v-if="delivery">{{ delivery.address }}</view>
        </view>
        <text class="arrow">›</text>
      </view>
      <view class="between mt16">
        <text class="muted small">已选地址可直接再次点击修改</text>
        <text class="small link" @click="swap">交换地址</text>
      </view>
    </view>

    <!-- 距离 / 价格预览（后端计算） -->
    <view class="card" v-if="pickup && delivery">
      <view class="between">
        <view class="title">配送距离（取件点 → 收货点）</view>
        <view class="bold">{{ estimate.distance !== null ? estimate.distance + ' km' : '计算中…' }}</view>
      </view>
      <view class="fee-box mt16" v-if="estimate.fee">
        <view class="between small"><text class="muted">起步价（含 {{ estimate.fee.includeKm }} km）</text><text>¥{{ estimate.fee.start.toFixed(2) }}</text></view>
        <view class="between small mt12">
          <text class="muted">里程加价（{{ estimate.fee.extraKm }} km × ¥{{ estimate.fee.pricePerKm }}）</text>
          <text>¥{{ estimate.fee.distance.toFixed(2) }}</text>
        </view>
        <view class="between small mt12" v-if="urgent">
          <text class="muted">加急加价</text><text>¥{{ estimate.fee.urgent.toFixed(2) }}</text>
        </view>
        <view class="divider"></view>
        <view class="between">
          <text class="bold">预估价</text>
          <text class="price" style="font-size: 40rpx">¥{{ estimate.fee.total.toFixed(2) }}</text>
        </view>
      </view>
      <view class="warn-box mt16" v-if="distanceError">{{ distanceError }}</view>
    </view>

    <!-- 物品信息 -->
    <view class="card">
      <view class="title mb12">{{ type === 'buy' ? '要买什么' : '物品信息' }}</view>
      <input
        v-if="type === 'buy'"
        class="textarea"
        style="min-height: 120rpx"
        v-model="goodsDesc"
        placeholder="例如：一份麻辣烫不要香菜、两瓶矿泉水"
      />
      <view class="chips mt16">
        <view
          v-for="t in itemTypes"
          :key="t"
          class="chip"
          :class="{ 'chip-active': itemType === t }"
          @click="itemType = t"
        >{{ t }}</view>
      </view>
      <textarea class="textarea mt16" v-model="remark" placeholder="备注：如易碎、请放门口、联系电话等" />
      <view class="between mt16">
        <view>
          <view class="bold">加急配送</view>
          <view class="muted mt8">加急费 ¥{{ config.urgentFee }}，骑手优先接单</view>
        </view>
        <switch :checked="urgent" color="#2b6cff" @change="onUrgent" />
      </view>
    </view>

    <view class="bottom-bar">
      <view class="flex1">
        <view class="small muted">预估合计</view>
        <view class="price" style="font-size: 40rpx">¥{{ estimate.fee ? estimate.fee.total.toFixed(2) : '0.00' }}</view>
      </view>
      <button class="btn btn-primary" style="width: 300rpx" :disabled="!canSubmit" @click="submit">
        提交订单
      </button>
    </view>
  </view>
</template>

<script>
import { orderApi, riderApi, requireLogin } from '@/common/api.js'

export default {
  data() {
    return {
      type: 'send',
      pickup: null,
      delivery: null,
      itemType: '文件',
      goodsDesc: '',
      remark: '',
      urgent: false,
      estimate: { distance: null, fee: null },
      distanceError: '',
      config: { urgentFee: 3, maxDistance: 10 },
      submitting: false,
      itemTypes: ['文件', '鲜花', '餐饮', '药品', '日用品', '其他']
    }
  },
  computed: {
    canSubmit() {
      return !!(this.pickup && this.delivery && this.estimate.fee && !this.distanceError && !this.submitting)
    }
  },
  onLoad(options) {
    if (options.type === 'buy') {
      this.type = 'buy'
      this.itemType = '餐饮'
      uni.setNavigationBarTitle({ title: '帮我买' })
    }
    uni.$on('place-picked', this.onPlacePicked)
    this.loadConfig()
  },
  onUnload() {
    uni.$off('place-picked', this.onPlacePicked)
  },
  methods: {
    async loadConfig() {
      try {
        const st = await riderApi('status', {}, { silent: true })
        this.config = st.config
      } catch (e) {}
    },
    choosePlace(key) {
      const cur = key === 'pickup' ? this.pickup : this.delivery
      let url = `/pages/picker/place?key=${key}`
      if (cur) url += `&lat=${cur.lat}&lng=${cur.lng}`
      uni.navigateTo({ url })
    },
    onPlacePicked({ key, place }) {
      this[key] = place
      this.refreshEstimate()
    },
    swap() {
      const tmp = this.pickup
      this.pickup = this.delivery
      this.delivery = tmp
      this.refreshEstimate()
    },
    onUrgent(e) {
      this.urgent = e.detail.value
      this.refreshEstimate()
    },
    /** 预估价格：调用后端 estimate，距离与金额都由后端计算 */
    async refreshEstimate() {
      if (!this.pickup || !this.delivery) return
      this.distanceError = ''
      this.estimate = { distance: null, fee: null }
      try {
        const res = await orderApi('estimate', {
          pickup: this.pickup,
          delivery: this.delivery,
          urgent: this.urgent
        }, { silent: true })
        this.estimate = res
      } catch (e) {
        // code 4001：超过最大配送里程
        this.distanceError = e.msg || '无法配送该距离'
        this.estimate = { distance: null, fee: null }
      }
    },
    async submit() {
      if (!requireLogin()) return
      if (!this.canSubmit) return
      this.submitting = true
      try {
        const order = await orderApi('create', {
          type: this.type,
          pickup: this.pickup,
          delivery: this.delivery,
          itemType: this.itemType,
          goodsDesc: this.goodsDesc,
          remark: this.remark,
          urgent: this.urgent
        }, { loading: true })
        uni.redirectTo({ url: `/pages/order/pay?id=${order._id}` })
      } catch (e) {
        // 下单被后端拦截（超距离）时，直接把原因展示在页面上
        if (e.code === 4001) this.distanceError = e.msg
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.create { padding-bottom: 180rpx; }
.addr-line { display: flex; align-items: flex-start; gap: 20rpx; padding: 8rpx 0; }
.dot { width: 18rpx; height: 18rpx; border-radius: 50%; margin-top: 10rpx; }
.dot-start { background: #2b6cff; }
.dot-end { background: #ff5a5f; }
.addr-divider { height: 40rpx; margin-left: 8rpx; border-left: 2rpx dashed #d9dfea; }
.arrow { color: #c0c6d2; font-size: 40rpx; align-self: center; }
.link { color: #2b6cff; }
.chips { display: flex; flex-wrap: wrap; gap: 16rpx; }
.fee-box { background: #f8faff; border-radius: 16rpx; padding: 24rpx; }
.warn-box {
  background: #fff1f0; color: #e5484d; border-radius: 12rpx;
  padding: 20rpx; font-size: 26rpx; line-height: 1.5;
}
.bottom-bar {
  position: fixed; left: 0; right: 0; bottom: 0;
  background: #fff; padding: 20rpx 32rpx calc(20rpx + env(safe-area-inset-bottom));
  display: flex; align-items: center; gap: 24rpx;
  box-shadow: 0 -6rpx 24rpx rgba(31, 35, 41, 0.06);
}
</style>
