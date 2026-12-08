<template>
  <view class="page">
    <!-- #ifndef H5 -->
    <view class="card" style="padding: 16rpx">
      <map
        class="map"
        :latitude="lat"
        :longitude="lng"
        :markers="markers"
        :scale="14"
        show-location
      ></map>
    </view>
    <!-- #endif -->

    <view class="card">
      <view class="title">{{ name }}</view>
      <view class="muted mt8">{{ lat.toFixed(5) }}, {{ lng.toFixed(5) }}</view>
      <button class="btn btn-primary btn-block mt16" @click="openMap">打开地图导航</button>
      <view class="muted small mt12">
        原型说明：调用系统/微信内置地图导航，不接入真实骑行路线规划
      </view>
    </view>
  </view>
</template>

<script>
import { DEMO_LOCATION } from '@/common/util.js'

export default {
  data() {
    return {
      lat: DEMO_LOCATION.lat,
      lng: DEMO_LOCATION.lng,
      name: '目的地',
      markers: []
    }
  },
  onLoad(options) {
    this.lat = Number(options.lat) || DEMO_LOCATION.lat
    this.lng = Number(options.lng) || DEMO_LOCATION.lng
    this.name = options.name ? decodeURIComponent(options.name) : '目的地'
    this.markers = [{ id: 1, latitude: this.lat, longitude: this.lng, width: 32, height: 32 }]
    uni.setNavigationBarTitle({ title: '导航 · ' + this.name })
  },
  methods: {
    openMap() {
      // #ifdef MP-WEIXIN
      uni.openLocation({
        latitude: this.lat,
        longitude: this.lng,
        name: this.name,
        scale: 16,
        fail: () => uni.showToast({ title: '打开地图失败', icon: 'none' })
      })
      // #endif
      // #ifdef H5
      uni.showModal({
        title: '导航（H5 演示）',
        content: `目的地：${this.name}\n坐标：${this.lat}, ${this.lng}\n\n真实导航请在微信小程序端点击（会调起微信内置地图）。`,
        showCancel: false
      })
      // #endif
    }
  }
}
</script>

<style scoped>
.map { width: 100%; height: 520rpx; border-radius: 16rpx; }
</style>
