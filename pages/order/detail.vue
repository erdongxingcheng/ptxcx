<template>
  <view class="page detail" v-if="order">
    <!-- 状态条 -->
    <view class="status-head" :class="headClass">
      <view class="h1">{{ statusText(order.status) }}</view>
      <view class="mt8" style="opacity: 0.9">{{ statusDesc }}</view>
      <view class="muted mt8" style="color: rgba(255,255,255,0.75)">{{ order.orderNo }}</view>
    </view>

    <!-- 地图：小程序显示真实地图，H5 用文字版路线，保证演示不中断 -->
    <!-- #ifndef H5 -->
    <view class="card map-card" v-if="markers.length >= 2">
      <map
        class="map"
        :latitude="mapCenter.lat"
        :longitude="mapCenter.lng"
        :markers="markers"
        :polyline="polyline"
        :scale="13"
      ></map>
      <view class="muted small mt12" v-if="showTrack">
        骑手轨迹：{{ trackPoints.length }} 个位置点 · 最近更新 {{ lastTrackText }}
      </view>
    </view>
    <!-- #endif -->

    <!-- #ifdef H5 -->
    <view class="card map-card">
      <view class="bold mb12">配送路线（H5 文字版）</view>
      <view class="row gap12"><view class="dot dot-start"></view><text class="ellipsis">{{ order.pickup.name }}</text></view>
      <view class="line"></view>
      <view class="row gap12"><view class="dot dot-end"></view><text class="ellipsis">{{ order.delivery.name }}</text></view>
      <view class="divider"></view>
      <view class="muted small">全程 {{ order.distance }} km</view>
      <view class="muted small mt8" v-if="order.riderLat">
        骑手当前位置：{{ Number(order.riderLat).toFixed(4) }}, {{ Number(order.riderLng).toFixed(4) }}
        （{{ fromNow(order.riderLocationAt) }}上报）
      </view>
    </view>
    <!-- #endif -->

    <!-- 取件码 / 送达码 -->
    <view class="card" v-if="['pending', 'accepted', 'picked'].includes(order.status)">
      <view class="title mb12">核验码</view>
      <view class="codes">
        <view class="code-box">
          <view class="muted small">取件码</view>
          <view class="code">{{ order.pickupCode }}</view>
          <view class="muted" style="font-size: 20rpx">骑手取件时核对</view>
        </view>
        <view class="code-box" :class="{ active: order.status === 'picked' }">
          <view class="muted small">送达码</view>
          <view class="code">{{ order.deliveryCode }}</view>
          <view class="muted" style="font-size: 20rpx">骑手送达时输入</view>
        </view>
      </view>
      <view class="muted small mt12" v-if="order.status === 'picked'">
        骑手已取件，请把「送达码」告知骑手完成订单
      </view>
    </view>

    <!-- 骑手信息 -->
    <view class="card" v-if="order.riderId">
      <view class="between">
        <view class="row gap16">
          <view class="rider-avatar">{{ order.riderName.slice(0, 1) }}</view>
          <view>
            <view class="bold">{{ order.riderName }}</view>
            <view class="muted mt8">评分 {{ rider ? rider.rating : '-' }} · {{ order.riderPhone }}</view>
          </view>
        </view>
        <text class="tag tag-green" v-if="order.status === 'accepted' || order.status === 'picked'">配送中</text>
      </view>
      <view class="row gap12 mt16">
        <button class="btn btn-sm btn-ghost flex1" @click="goChat">联系骑手</button>
        <button class="btn btn-sm btn-primary flex1" @click="goCallPage">语音通话</button>
        <button class="btn btn-sm btn-ghost flex1" @click="openNav">地图导航</button>
      </view>
    </view>

    <!-- 地址 -->
    <view class="card">
      <view class="addr-row">
        <view class="dot dot-start"></view>
        <view class="flex1">
          <view class="small muted">{{ order.type === 'buy' ? '购买地点' : '取件地址' }}</view>
          <view class="bold mt8">{{ order.pickup.name }}</view>
          <view class="muted mt8">{{ order.pickup.address }}</view>
        </view>
      </view>
      <view class="addr-line"></view>
      <view class="addr-row">
        <view class="dot dot-end"></view>
        <view class="flex1">
          <view class="small muted">收货地址</view>
          <view class="bold mt8">{{ order.delivery.name }}</view>
          <view class="muted mt8">{{ order.delivery.address }}</view>
        </view>
      </view>
    </view>

    <!-- 订单信息 -->
    <view class="card">
      <view class="title mb12">订单信息</view>
      <view class="between small"><text class="muted">订单类型</text><text>{{ typeText(order.type) }}</text></view>
      <view class="between small mt12"><text class="muted">物品类型</text><text>{{ order.itemType }}</text></view>
      <view class="between small mt12" v-if="order.goodsDesc"><text class="muted">代购内容</text><text class="ellipsis" style="max-width: 420rpx">{{ order.goodsDesc }}</text></view>
      <view class="between small mt12"><text class="muted">备注</text><text class="ellipsis" style="max-width: 420rpx">{{ order.remark || '无' }}</text></view>
      <view class="between small mt12"><text class="muted">是否加急</text><text>{{ order.urgent ? '加急' : '普通' }}</text></view>
      <view class="between small mt12"><text class="muted">配送距离</text><text>{{ order.distance }} km</text></view>
      <view class="between small mt12"><text class="muted">下单时间</text><text>{{ formatTime(order.createdAt) }}</text></view>
      <view class="between small mt12" v-if="order.paidAt"><text class="muted">支付时间</text><text>{{ formatTime(order.paidAt) }}</text></view>
      <view class="between small mt12" v-if="order.cancelReason"><text class="muted">取消原因</text><text>{{ order.cancelReason }}</text></view>
      <view class="divider"></view>
      <view class="between">
        <text class="bold">合计</text>
        <text class="price" style="font-size: 36rpx">¥{{ order.fee.total.toFixed(2) }}</text>
      </view>
    </view>

    <!-- 评价展示 -->
    <view class="card" v-if="order.review">
      <view class="between">
        <view class="title">我的评价</view>
        <view class="stars">{{ '★'.repeat(order.review.stars) }}{{ '☆'.repeat(5 - order.review.stars) }}</view>
      </view>
      <view class="muted mt12">{{ order.review.content || '未填写评价内容' }}</view>
    </view>

    <!-- 底部操作 -->
    <view class="bottom-bar">
      <button class="btn btn-sm btn-ghost" style="flex: 1" @click="goComplaint" v-if="canComplain">投诉</button>
      <button class="btn btn-sm btn-primary" style="flex: 1" v-if="order.status === 'pending_pay'" @click="goPay">去支付</button>
      <button class="btn btn-sm btn-danger" style="flex: 1" v-if="['pending_pay', 'pending'].includes(order.status)" @click="cancel">取消订单</button>
      <button class="btn btn-sm btn-primary" style="flex: 1" v-if="order.status === 'completed' && !order.review" @click="goReview">评价</button>
      <button class="btn btn-sm btn-ghost" style="flex: 1" v-if="['accepted', 'picked'].includes(order.status)" @click="urge">催单</button>
      <button class="btn btn-sm btn-ghost" style="flex: 1" @click="goChat" v-if="order.riderId">联系骑手</button>
    </view>
  </view>

  <view class="page" v-else>
    <view class="empty">加载中…</view>
  </view>
</template>

<script>
import { orderApi, riderApi } from '@/common/api.js'
import { statusText, typeText, formatTime, fromNow, confirm } from '@/common/util.js'
import { goCall, checkIncomingCall } from '@/common/call.js'

export default {
  data() {
    return {
      id: '',
      order: null,
      rider: null,
      markers: [],
      polyline: [],
      mapCenter: { lat: 39.9087, lng: 116.461 },
      timer: null,
      notifiedCallId: ''
    }
  },
  computed: {
    headClass() {
      if (!this.order) return ''
      if (this.order.status === 'completed') return 'head-green'
      if (this.order.status === 'cancelled') return 'head-gray'
      return 'head-blue'
    },
    statusDesc() {
      const s = this.order && this.order.status
      const map = {
        pending_pay: '请尽快完成支付，支付后进入抢单池',
        pending: '已推送给附近骑手，等待接单中',
        accepted: '骑手已接单，正在前往取件点',
        picked: '骑手已取件，正在配送途中',
        completed: '订单已完成，感谢使用',
        cancelled: '订单已取消'
      }
      return map[s] || ''
    },
    showTrack() {
      return this.order && ['accepted', 'picked', 'completed'].includes(this.order.status)
    },
    trackPoints() {
      return (this.order && this.order.track) || []
    },
    lastTrackText() {
      const t = this.trackPoints
      return t.length ? fromNow(t[t.length - 1].ts) : '暂无'
    },
    canComplain() {
      return this.order && !this.order.complained && ['accepted', 'picked', 'completed'].includes(this.order.status)
    }
  },
  onLoad(options) {
    this.id = options.id
    this.load()
    this.startPolling()
  },
  onShow() {
    this.startPolling()
  },
  onHide() {
    this.stopPolling()
  },
  onUnload() {
    this.stopPolling()
  },
  methods: {
    statusText, typeText, formatTime, fromNow,
    startPolling() {
      if (this.timer) return
      this.timer = setInterval(() => {
        if (this.order && ['pending', 'accepted', 'picked'].includes(this.order.status)) this.load(true)
        if (this.order && this.order.riderId) this.checkCall()
      }, 5000)
    },
    stopPolling() {
      if (this.timer) clearInterval(this.timer)
      this.timer = null
    },
    async checkCall() {
      this.notifiedCallId = await checkIncomingCall(this.id, this.notifiedCallId)
    },
    async load(silentRefresh = false) {
      try {
        const res = await orderApi('detail', { orderId: this.id }, { silent: silentRefresh })
        this.order = res.order
        this.rider = res.rider
        this.buildMap()
      } catch (e) {}
    },
    buildMap() {
      const o = this.order
      if (!o) return
      this.mapCenter = { lat: o.pickup.lat, lng: o.pickup.lng }

      const markers = [
        { id: 1, latitude: o.pickup.lat, longitude: o.pickup.lng, width: 28, height: 28, callout: { content: '取件', display: 'ALWAYS', fontSize: 11, padding: 4 } },
        { id: 2, latitude: o.delivery.lat, longitude: o.delivery.lng, width: 28, height: 28, callout: { content: '送达', display: 'ALWAYS', fontSize: 11, padding: 4 } }
      ]
      if (o.riderLat && o.riderLng) {
        markers.push({ id: 3, latitude: o.riderLat, longitude: o.riderLng, width: 32, height: 32, callout: { content: '骑手', display: 'ALWAYS', fontSize: 11, padding: 4 } })
        this.mapCenter = { lat: o.riderLat, lng: o.riderLng }
      }
      this.markers = markers

      // 轨迹线：历史轨迹 + 骑手实时位置
      const points = (o.track || []).map((p) => ({ latitude: p.lat, longitude: p.lng }))
      if (o.riderLat) points.push({ latitude: o.riderLat, longitude: o.riderLng })
      this.polyline = points.length > 1
        ? [{ points, color: '#2b6cff', width: 5, arrowLine: true }]
        : []
    },
    goPay() {
      uni.navigateTo({ url: `/pages/order/pay?id=${this.id}` })
    },
    goReview() {
      uni.navigateTo({ url: `/pages/order/review?id=${this.id}` })
    },
    goComplaint() {
      uni.navigateTo({ url: `/pages/complaint/create?id=${this.id}` })
    },
    goChat() {
      uni.navigateTo({ url: `/pages/order/chat?id=${this.id}` })
    },
    goCallPage() {
      goCall(this.id)
    },
    /** 催单：往会话里发一条消息，骑手端配送页轮询到后会弹窗提醒 */
    async urge() {
      try {
        await orderApi('sendMessage', {
          orderId: this.id,
          content: '【催单】师傅您好，麻烦快一点，谢谢！'
        }, { loading: true })
        uni.showToast({ title: '已提醒骑手', icon: 'none' })
      } catch (e) {}
    },
    openNav() {
      uni.navigateTo({ url: `/pages/rider/nav?lat=${this.order.delivery.lat}&lng=${this.order.delivery.lng}&name=${encodeURIComponent(this.order.delivery.name)}` })
    },
    async cancel() {
      const ok = await confirm('确定取消该订单吗？')
      if (!ok) return
      try {
        await orderApi('cancel', { orderId: this.id, reason: '用户取消' }, { loading: true })
        uni.showToast({ title: '已取消', icon: 'none' })
        this.load()
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.detail { padding-bottom: 180rpx; padding-top: 0; }
.status-head {
  margin: 0 -24rpx 20rpx; padding: 40rpx;
  color: #fff;
}
.head-blue { background: linear-gradient(135deg, #2b6cff, #5b93ff); }
.head-green { background: linear-gradient(135deg, #16a34a, #34d399); }
.head-gray { background: linear-gradient(135deg, #8a94a6, #aab3c2); }
.map { width: 100%; height: 400rpx; border-radius: 16rpx; }
.map-card { padding: 16rpx; }
.codes { display: flex; gap: 20rpx; }
.code-box {
  flex: 1; background: #f8faff; border-radius: 16rpx; padding: 24rpx;
  text-align: center; border: 2rpx solid transparent;
}
.code-box.active { background: #eaf1ff; border-color: #2b6cff; }
.code { font-size: 52rpx; font-weight: 700; letter-spacing: 8rpx; color: #2b6cff; margin: 8rpx 0; }
.rider-avatar {
  width: 88rpx; height: 88rpx; border-radius: 50%;
  background: #2b6cff; color: #fff; text-align: center; line-height: 88rpx;
  font-size: 34rpx; font-weight: 600;
}
.addr-row { display: flex; gap: 20rpx; align-items: flex-start; }
.addr-line { height: 40rpx; margin-left: 6rpx; border-left: 2rpx dashed #d9dfea; }
.dot { width: 16rpx; height: 16rpx; border-radius: 50%; margin-top: 10rpx; }
.dot-start { background: #2b6cff; }
.dot-end { background: #ff5a5f; }
.stars { color: #ff9f1c; letter-spacing: 4rpx; }
.bottom-bar {
  position: fixed; left: 0; right: 0; bottom: 0; background: #fff;
  padding: 20rpx 24rpx calc(20rpx + env(safe-area-inset-bottom));
  display: flex; gap: 16rpx;
  box-shadow: 0 -6rpx 24rpx rgba(31, 35, 41, 0.06);
}
</style>
