<template>
  <view class="page hall">
    <view class="radius-bar">
      <view class="between">
        <view>
          <view class="h1" style="font-size: 34rpx; color: #fff">订单大厅</view>
          <view class="sub mt8">
            派单半径 {{ info.radius }} km
            <text v-if="info.riderRadius && info.riderRadius < info.platformRadius">（平台 {{ info.platformRadius }} km / 我的 {{ info.riderRadius }} km 取较小值）</text>
          </view>
        </view>
        <button class="btn btn-sm" style="background: rgba(255,255,255,0.2); color: #fff" @click="refresh">刷新</button>
      </view>
      <view class="sub mt12" v-if="info.riderLocation">
        我的位置：{{ Number(info.riderLocation.lat).toFixed(5) }}, {{ Number(info.riderLocation.lng).toFixed(5) }}
      </view>
    </view>

    <!-- 围栏说明（答辩用：说明逻辑在后端） -->
    <view class="card explain">
      <view class="bold mb8">为什么只看到这些订单？</view>
      <view class="muted">
        云函数以「订单取件点」为圆心，计算「骑手实时位置 → 取件点」距离，
        只下发半径 {{ info.radius }} km 内的订单；抢单时后端会重新读取骑手最新坐标再校验一次。
      </view>
    </view>

    <view class="card order-card" v-for="o in list" :key="o._id">
      <view class="between">
        <view class="row gap8">
          <text class="tag tag-blue">{{ typeText(o.type) }}</text>
          <text class="tag tag-orange" v-if="o.urgent">加急</text>
          <text class="tag tag-gray" v-if="o.itemType">{{ o.itemType }}</text>
        </view>
        <text class="price">¥{{ o.fee.total.toFixed(2) }}</text>
      </view>

      <view class="route mt16">
        <view class="row gap12">
          <view class="dot dot-start"></view>
          <text class="ellipsis flex1">{{ o.pickup.name }}</text>
          <text class="muted small">距你 {{ o.pickupDistance }} km</text>
        </view>
        <view class="line"></view>
        <view class="row gap12">
          <view class="dot dot-end"></view>
          <text class="ellipsis flex1">{{ o.delivery.name }}</text>
          <text class="muted small">全程 {{ o.deliveryDistance }} km</text>
        </view>
      </view>

      <view class="between mt16">
        <view class="muted small">{{ fromNow(o.createdAt) }}发布 · {{ o.remark || '无备注' }}</view>
        <button class="btn btn-primary btn-sm" style="width: 180rpx" @click="grab(o)">抢单</button>
      </view>
    </view>

    <view class="empty" v-if="!list.length && loaded">
      半径 {{ info.radius }} km 内暂无待接单订单
      <view class="muted mt12">可以尝试切换更大的接单半径，或等待用户下单</view>
    </view>
  </view>
</template>

<script>
import { riderApi } from '@/common/api.js'
import { typeText, fromNow, getLocation } from '@/common/util.js'

export default {
  data() {
    return {
      list: [],
      info: { radius: 3, platformRadius: 3, riderRadius: 3, riderLocation: null },
      loaded: false,
      loading: false
    }
  },
  onShow() {
    this.refresh()
  },
  onPullDownRefresh() {
    this.refresh().then(() => uni.stopPullDownRefresh())
  },
  methods: {
    typeText,
    fromNow,
    async refresh() {
      if (this.loading) return
      this.loading = true
      try {
        // 先补一次位置上报，保证“定位新鲜”，避免演示时因位置过期看不到订单
        const loc = await getLocation()
        await riderApi('reportLocation', { lat: loc.lat, lng: loc.lng }, { silent: true }).catch(() => {})
        await this.loadHall()
      } finally {
        this.loading = false
        this.loaded = true
        uni.stopPullDownRefresh()
      }
    },
    async loadHall() {
      try {
        const res = await riderApi('hall', {}, { silent: true })
        this.list = res.list || []
        this.info = res
      } catch (e) {
        this.list = []
        if (e && e.msg) uni.showToast({ title: e.msg, icon: 'none', duration: 2500 })
      }
    },
    async grab(o) {
      uni.showLoading({ title: '校验距离…', mask: true })
      try {
        const res = await riderApi('grab', { orderId: o._id }, { silent: true })
        uni.hideLoading()
        uni.showToast({ title: `抢单成功（距取件点 ${res.distance} km）`, icon: 'none' })
        setTimeout(() => {
          uni.redirectTo({ url: `/pages/rider/order?id=${o._id}` })
        }, 800)
      } catch (e) {
        uni.hideLoading()
        // 后端二次校验失败 / 被抢走，都会在这里提示
        uni.showModal({
          title: '抢单失败',
          content: (e && e.msg) || '请稍后重试',
          showCancel: false
        })
        this.loadHall()
      }
    }
  }
}
</script>

<style scoped>
.hall { padding-top: 0; }
.radius-bar {
  margin: 0 -24rpx 20rpx; padding: 32rpx 40rpx;
  background: linear-gradient(150deg, #1b4fd8, #2b6cff);
  color: #fff;
}
.sub { font-size: 24rpx; opacity: 0.88; }
.explain { background: #f8faff; }
.route { background: #f8faff; border-radius: 14rpx; padding: 20rpx; }
.dot { width: 14rpx; height: 14rpx; border-radius: 50%; flex-shrink: 0; }
.dot-start { background: #2b6cff; }
.dot-end { background: #ff5a5f; }
.line { height: 24rpx; margin-left: 6rpx; border-left: 2rpx dashed #d9dfea; }
</style>
