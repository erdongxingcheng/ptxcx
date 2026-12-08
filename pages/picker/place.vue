<template>
  <view class="page picker">
    <!-- 地图预览：小程序端展示真实地图，H5 端（未配地图 key）用占位卡片，保证演示不中断 -->
    <!-- #ifndef H5 -->
    <map
      class="map"
      :latitude="center.lat"
      :longitude="center.lng"
      :scale="14"
      :markers="markers"
      show-location
    ></map>
    <!-- #endif -->
    <!-- #ifdef H5 -->
    <view class="map-fallback">
      <view class="bold">地图选点（H5 演示占位）</view>
      <view class="muted mt8">微信小程序端会显示真实地图；H5 端为兼容演示改用下方地点列表选点</view>
    </view>
    <!-- #endif -->

    <view class="card">
      <view class="row gap12">
        <input
          class="input flex1"
          v-model="keyword"
          placeholder="搜索地点，如：国贸 / 三里屯"
          confirm-type="search"
          @confirm="search"
        />
        <button class="btn btn-primary btn-sm" @click="search">搜索</button>
      </view>
      <view class="row gap12 mt16">
        <button class="btn btn-sm btn-ghost flex1" @click="useCurrent">使用当前定位</button>
        <!-- #ifdef MP-WEIXIN -->
        <button class="btn btn-sm btn-ghost flex1" @click="chooseByWxMap">微信地图选点</button>
        <!-- #endif -->
      </view>
      <view class="muted mt12" v-if="isDemoLoc">当前使用演示定位（北京国贸），未获取到真实 GPS</view>
    </view>

    <view class="card">
      <view class="between mb12">
        <view class="title">{{ keyword ? '搜索结果' : '常用地点（演示数据）' }}</view>
        <text class="muted">{{ places.length }} 个</text>
      </view>
      <view
        v-for="(p, i) in places"
        :key="i"
        class="place-item"
        @click="pick(p)"
      >
        <view class="place-icon">📍</view>
        <view class="flex1">
          <view class="bold">{{ p.name }}</view>
          <view class="muted mt8">{{ p.address }}</view>
        </view>
        <text class="muted small">{{ p.lat.toFixed(4) }},{{ p.lng.toFixed(4) }}</text>
      </view>
      <view class="empty" v-if="!places.length">没有找到地点，换个关键词试试</view>
    </view>

    <view class="muted center">
      提示：选择「中关村软件园」等远距离地点，可演示下单时超过最大配送里程被后端拦截
    </view>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'
import { getLocation, DEMO_LOCATION, debounce } from '@/common/util.js'

export default {
  data() {
    return {
      key: 'pickup',
      keyword: '',
      center: { lat: DEMO_LOCATION.lat, lng: DEMO_LOCATION.lng },
      markers: [],
      places: [],
      isDemoLoc: false
    }
  },
  onLoad(options) {
    this.key = options.key || 'pickup'
    if (options.lat && options.lng) {
      this.center = { lat: Number(options.lat), lng: Number(options.lng) }
    }
    this.updateMarker()
    this.loadPlaces()
    this.locate()
  },
  methods: {
    updateMarker() {
      this.markers = [{
        id: 1,
        latitude: this.center.lat,
        longitude: this.center.lng,
        width: 32,
        height: 32
      }]
    },
    async locate() {
      const loc = await getLocation()
      this.isDemoLoc = !!loc.isDemo
      this.center = { lat: loc.lat, lng: loc.lng }
      this.updateMarker()
    },
    async loadPlaces() {
      try {
        const res = await orderApi('demoPlaces', {}, { silent: true })
        this.places = res.list
      } catch (e) {
        this.places = []
      }
    },
    search: debounce(async function () {
      const kw = this.keyword.trim()
      if (!kw) return this.loadPlaces()
      try {
        const res = await orderApi('searchPlace', { keyword: kw }, { silent: true })
        this.places = res.list
        if (res.list && res.list[0]) {
          this.center = { lat: res.list[0].lat, lng: res.list[0].lng }
          this.updateMarker()
        }
      } catch (e) {}
    }, 300),
    useCurrent() {
      const p = {
        name: this.isDemoLoc ? '当前位置（演示）' : '我的当前位置',
        address: `经纬度 ${this.center.lat.toFixed(5)}, ${this.center.lng.toFixed(5)}`,
        lat: this.center.lat,
        lng: this.center.lng
      }
      this.pick(p)
    },
    chooseByWxMap() {
      uni.chooseLocation({
        success: (res) => {
          if (!res.latitude) return
          this.pick({
            name: res.name || '地图选点',
            address: res.address || '',
            lat: res.latitude,
            lng: res.longitude
          })
        },
        fail: () => uni.showToast({ title: '未选择地点', icon: 'none' })
      })
    },
    pick(p) {
      // 通过全局事件把结果回传给下单页（避免页面栈参数限制）
      uni.$emit('place-picked', { key: this.key, place: p })
      uni.navigateBack()
    }
  }
}
</script>

<style scoped>
.map { width: 100%; height: 420rpx; border-radius: 20rpx; margin-bottom: 20rpx; }
.map-fallback {
  height: 240rpx; border-radius: 20rpx; margin-bottom: 20rpx;
  background: repeating-linear-gradient(45deg, #eef3ff, #eef3ff 20rpx, #f7f9ff 20rpx, #f7f9ff 40rpx);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 0 40rpx; text-align: center;
}
.place-item {
  display: flex; align-items: center; gap: 16rpx;
  padding: 22rpx 0; border-bottom: 1rpx solid #f2f4f8;
}
.place-item:last-child { border-bottom: none; }
.place-icon { font-size: 32rpx; }
</style>
