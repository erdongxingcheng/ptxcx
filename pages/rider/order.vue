<template>
  <view class="page rider-order" v-if="order">
    <view class="status-head">
      <view class="h1" style="font-size: 40rpx">{{ statusText(order.status) }}</view>
      <view class="sub mt8">{{ order.orderNo }}</view>
      <view class="sub mt8" v-if="order.status === 'accepted'">请前往取件点取件</view>
      <view class="sub mt8" v-if="order.status === 'picked'">请送达后向用户索取送达码</view>
    </view>

    <!-- #ifndef H5 -->
    <view class="card" style="padding: 16rpx">
      <map
        class="map"
        :latitude="order.pickup.lat"
        :longitude="order.pickup.lng"
        :markers="markers"
        :polyline="polyline"
        :scale="13"
        show-location
      ></map>
    </view>
    <!-- #endif -->

    <view class="card">
      <view class="addr-row">
        <view class="dot dot-start"></view>
        <view class="flex1">
          <view class="small muted">{{ order.type === 'buy' ? '购买地点' : '取件地址' }}</view>
          <view class="bold mt8">{{ order.pickup.name }}</view>
          <view class="muted mt8">{{ order.pickup.address }}</view>
        </view>
        <button class="btn btn-sm btn-ghost" @click="navTo(order.pickup)">导航</button>
      </view>
      <view class="addr-line"></view>
      <view class="addr-row">
        <view class="dot dot-end"></view>
        <view class="flex1">
          <view class="small muted">收货地址</view>
          <view class="bold mt8">{{ order.delivery.name }}</view>
          <view class="muted mt8">{{ order.delivery.address }}</view>
        </view>
        <button class="btn btn-sm btn-ghost" @click="navTo(order.delivery)">导航</button>
      </view>
    </view>

    <view class="card">
      <view class="between">
        <view class="bold">用户：{{ order.userName || order.userPhone }}</view>
        <view class="row gap12">
          <button class="btn btn-sm btn-ghost" @click="goChat">联系用户</button>
          <button class="btn btn-sm btn-primary" @click="goCallPage">语音通话</button>
        </view>
      </view>
      <view class="divider"></view>
      <view class="between small"><text class="muted">物品类型</text><text>{{ order.itemType }}</text></view>
      <view class="between small mt12" v-if="order.goodsDesc"><text class="muted">代购内容</text><text class="ellipsis" style="max-width: 400rpx">{{ order.goodsDesc }}</text></view>
      <view class="between small mt12"><text class="muted">备注</text><text class="ellipsis" style="max-width: 400rpx">{{ order.remark || '无' }}</text></view>
      <view class="between small mt12"><text class="muted">取送距离</text><text>{{ order.distance }} km</text></view>
      <view class="between small mt12"><text class="muted">本单收入</text><text class="price">¥{{ order.fee.total.toFixed(2) }}</text></view>
    </view>

    <!-- 操作区 -->
    <view class="card" v-if="order.status === 'accepted'">
      <view class="title mb12">取件核验</view>
      <input class="input" v-model="pickupCode" placeholder="取件码（用户提供，可留空演示）" />
      <view class="row gap12 mt16">
        <button class="btn btn-sm btn-ghost flex1" @click="choosePhoto">
          {{ photo ? '已上传凭证' : '上传取件照片' }}
        </button>
        <button class="btn btn-sm btn-primary flex1" @click="arrive">已到达取件点</button>
      </view>
      <image v-if="photo" :src="photo" mode="aspectFill" class="proof mt16" />
      <button class="btn btn-primary btn-block mt16" @click="pickup">确认已取件</button>
    </view>

    <view class="card" v-if="order.status === 'picked'">
      <view class="title mb12">确认送达</view>
      <view class="muted mb12">请向用户索取 4 位送达码（用户端订单详情可见）</view>
      <input class="input" v-model="deliveryCode" type="number" maxlength="4" placeholder="请输入送达码" />
      <button class="btn btn-primary btn-block mt16" @click="deliver">提交并完成订单</button>
      <view class="muted small mt12">完成时会把本单金额结算到你的骑手钱包（模拟）</view>
    </view>

    <view class="card" v-if="order.status === 'completed'">
      <view class="title" style="color: #16a34a">订单已完成</view>
      <view class="muted mt8">本单收入 ¥{{ order.fee.total.toFixed(2) }} 已结算到钱包</view>
      <button class="btn btn-primary btn-block mt16" @click="backHall">返回订单大厅</button>
    </view>
  </view>

  <view class="page" v-else><view class="empty">加载中…</view></view>
</template>

<script>
import { orderApi, riderApi } from '@/common/api.js'
import { statusText, formatTime } from '@/common/util.js'
import { goCall, checkIncomingCall } from '@/common/call.js'

export default {
  data() {
    return {
      id: '',
      order: null,
      pickupCode: '',
      deliveryCode: '',
      photo: '',
      markers: [],
      polyline: [],
      timer: null,
      msgCount: null,
      notifiedCallId: ''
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
    statusText,
    formatTime,
    startPolling() {
      if (this.timer) return
      this.timer = setInterval(() => this.load(true), 10000)
    },
    stopPolling() {
      if (this.timer) clearInterval(this.timer)
      this.timer = null
    },
    goCallPage() {
      goCall(this.id)
    },
    async load(silent = false) {
      try {
        const res = await orderApi('detail', { orderId: this.id }, { silent: true })
        this.order = res.order
        this.buildMap()
      } catch (e) {
        if (!silent) uni.showToast({ title: '订单加载失败', icon: 'none' })
      }
      this.checkMessages()
      this.notifiedCallId = await checkIncomingCall(this.id, this.notifiedCallId)
    },
    /** 轮询会话：用户催单 / 留言时弹窗提示（页面弹窗模拟通知，不接真实推送） */
    async checkMessages() {
      try {
        const res = await orderApi('messages', { orderId: this.id }, { silent: true })
        const list = res.list || []
        if (this.msgCount !== null && list.length > this.msgCount) {
          const last = list[list.length - 1]
          if (last && last.from === 'user') {
            uni.showModal({ title: '用户消息', content: last.content, showCancel: false })
          }
        }
        this.msgCount = list.length
      } catch (e) {}
    },
    buildMap() {
      const o = this.order
      if (!o) return
      const markers = [
        { id: 1, latitude: o.pickup.lat, longitude: o.pickup.lng, width: 28, height: 28, callout: { content: '取件', display: 'ALWAYS', fontSize: 11 } },
        { id: 2, latitude: o.delivery.lat, longitude: o.delivery.lng, width: 28, height: 28, callout: { content: '送达', display: 'ALWAYS', fontSize: 11 } }
      ]
      if (o.riderLat) markers.push({ id: 3, latitude: o.riderLat, longitude: o.riderLng, width: 30, height: 30, callout: { content: '我', display: 'ALWAYS', fontSize: 11 } })
      this.markers = markers
      const points = (o.track || []).map((p) => ({ latitude: p.lat, longitude: p.lng }))
      if (o.riderLat) points.push({ latitude: o.riderLat, longitude: o.riderLng })
      this.polyline = points.length > 1 ? [{ points, color: '#2b6cff', width: 5 }] : []
    },
    choosePhoto() {
      uni.chooseImage({
        count: 1,
        success: async (res) => {
          const path = res.tempFilePaths[0]
          try {
            const up = await uniCloud.uploadFile({ filePath: path })
            this.photo = up.fileID
          } catch (e) {
            this.photo = path
          }
        }
      })
    },
    async arrive() {
      try {
        await riderApi('arrive', { orderId: this.id }, { loading: true })
        uni.showToast({ title: '已标记到达', icon: 'none' })
      } catch (e) {}
    },
    async pickup() {
      try {
        await riderApi('pickup', {
          orderId: this.id, pickupCode: this.pickupCode, photo: this.photo
        }, { loading: true })
        uni.showToast({ title: '已取件', icon: 'success' })
        this.load()
      } catch (e) {}
    },
    async deliver() {
      if (!this.deliveryCode) return uni.showToast({ title: '请输入送达码', icon: 'none' })
      try {
        const res = await riderApi('deliver', {
          orderId: this.id, deliveryCode: this.deliveryCode
        }, { loading: true })
        uni.showModal({
          title: '配送完成',
          content: `本单收入 ¥${res.income.toFixed(2)} 已结算到钱包`,
          showCancel: false
        })
        this.load()
      } catch (e) {}
    },
    navTo(place) {
      uni.navigateTo({
        url: `/pages/rider/nav?lat=${place.lat}&lng=${place.lng}&name=${encodeURIComponent(place.name)}`
      })
    },
    goChat() {
      uni.navigateTo({ url: `/pages/order/chat?id=${this.id}` })
    },
    backHall() {
      uni.redirectTo({ url: '/pages/rider/hall' })
    }
  }
}
</script>

<style scoped>
.rider-order { padding-top: 0; }
.status-head {
  margin: 0 -24rpx 20rpx; padding: 36rpx 40rpx;
  background: linear-gradient(150deg, #1b4fd8, #2b6cff);
  color: #fff;
}
.status-head .h1 { color: #fff; }
.sub { font-size: 24rpx; opacity: 0.88; }
.map { width: 100%; height: 360rpx; border-radius: 14rpx; }
.addr-row { display: flex; gap: 16rpx; align-items: flex-start; }
.addr-line { height: 40rpx; margin-left: 6rpx; border-left: 2rpx dashed #d9dfea; }
.dot { width: 16rpx; height: 16rpx; border-radius: 50%; margin-top: 10rpx; }
.dot-start { background: #2b6cff; }
.dot-end { background: #ff5a5f; }
.proof { width: 200rpx; height: 200rpx; border-radius: 12rpx; }
</style>
