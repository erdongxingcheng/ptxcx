<template>
  <view class="page">
    <admin-nav current="orders" />

    <view class="card">
      <view class="row gap12 wrap">
        <view
          v-for="f in filters"
          :key="f.value"
          class="chip"
          :class="{ 'chip-active': status === f.value }"
          @click="status = f.value; load()"
        >{{ f.label }}</view>
      </view>
      <view class="row gap12 mt16">
        <input class="input flex1" v-model="keyword" placeholder="订单号 / 用户手机号 / 骑手姓名" @confirm="search" />
        <button class="btn btn-primary btn-sm" style="width: 140rpx" @click="search">搜索</button>
      </view>
    </view>

    <view class="card">
      <view class="between mb12">
        <view class="title">订单列表</view>
        <text class="muted small">共 {{ total }} 单</text>
      </view>

      <view class="tr th">
        <view class="td" style="flex: 1.4">订单号 / 时间</view>
        <view class="td" style="flex: 1.2">路线</view>
        <view class="td">金额</view>
        <view class="td">骑手</view>
        <view class="td">状态</view>
        <view class="td" style="flex: 1.3">操作</view>
      </view>

      <view class="tr" v-for="o in list" :key="o._id">
        <view class="td" style="flex: 1.4">
          <view class="small bold">{{ o.orderNo }}</view>
          <view class="muted" style="font-size: 20rpx">{{ o.userPhone }} · {{ formatTime(o.createdAt) }}</view>
        </view>
        <view class="td" style="flex: 1.2">
          <view class="small">{{ o.pickup.name }}</view>
          <view class="muted" style="font-size: 20rpx">→ {{ o.delivery.name }} · {{ o.distance }}km</view>
        </view>
        <view class="td">¥{{ o.fee.total.toFixed(2) }}</view>
        <view class="td">
          <view class="small">{{ o.riderName || '未派单' }}</view>
          <view class="muted" style="font-size: 20rpx" v-if="o.grabDistance">
            距取件 {{ o.grabDistance }}km
          </view>
        </view>
        <view class="td">
          <text class="small" :class="statusColor(o.status)">{{ statusText(o.status) }}</text>
        </view>
        <view class="td" style="flex: 1.3">
          <text class="op" @click="showDetail(o)">详情</text>
          <text class="op" v-if="o.status === 'pending'" @click="openAssign(o)">派单</text>
          <text class="op danger" v-if="!['completed', 'cancelled'].includes(o.status)" @click="cancel(o)">取消</text>
        </view>
      </view>

      <view class="empty" v-if="!list.length" style="padding: 60rpx 0">暂无订单</view>

      <view class="row gap12 mt16" style="justify-content: center">
        <button class="btn btn-sm btn-ghost" :disabled="page <= 1" @click="prev">上一页</button>
        <text class="muted small">第 {{ page }} 页</text>
        <button class="btn btn-sm btn-ghost" :disabled="list.length < size" @click="next">下一页</button>
      </view>
    </view>

    <!-- 手动派单 -->
    <view class="overlay" v-if="assignOrder" @click="assignOrder = null">
      <view class="panel" @click.stop>
        <view class="title mb8">手动派单</view>
        <view class="muted small mb12">订单 {{ assignOrder.orderNo }} · 人工指派不受半径围栏限制</view>
        <scroll-view scroll-y style="max-height: 50vh">
          <view
            v-for="r in approvedRiders"
            :key="r._id"
            class="rider-line"
            @click="doAssign(r)"
          >
            <view class="flex1">
              <view class="bold small">{{ r.name }} · {{ r.phone }}</view>
              <view class="muted" style="font-size: 20rpx">
                {{ r.online ? '在线' : '休息' }} · 半径 {{ r.radius }}km · {{ r.locationText }}
              </view>
            </view>
            <text class="op">指派</text>
          </view>
          <view class="empty" v-if="!approvedRiders.length" style="padding: 40rpx 0">暂无已审核骑手</view>
        </scroll-view>
        <button class="btn btn-sm btn-ghost btn-block mt16" @click="assignOrder = null">关闭</button>
      </view>
    </view>

    <!-- 订单详情 -->
    <view class="overlay" v-if="detail" @click="detail = null">
      <view class="panel" @click.stop>
        <view class="between mb12">
          <view class="title">订单详情</view>
          <text class="muted" @click="detail = null">关闭</text>
        </view>
        <scroll-view scroll-y style="max-height: 60vh">
          <view class="d-row"><text class="muted">订单号</text><text>{{ detail.orderNo }}</text></view>
          <view class="d-row"><text class="muted">状态</text><text>{{ statusText(detail.status) }}</text></view>
          <view class="d-row"><text class="muted">类型</text><text>{{ detail.type === 'buy' ? '帮我买' : '帮我送' }}</text></view>
          <view class="d-row"><text class="muted">用户</text><text>{{ detail.userName }} {{ detail.userPhone }}</text></view>
          <view class="d-row"><text class="muted">取件</text><text class="flex1" style="text-align: right">{{ detail.pickup.name }}</text></view>
          <view class="d-row"><text class="muted">收货</text><text class="flex1" style="text-align: right">{{ detail.delivery.name }}</text></view>
          <view class="d-row"><text class="muted">取送距离</text><text>{{ detail.distance }} km</text></view>
          <view class="d-row"><text class="muted">取件码 / 送达码</text><text>{{ detail.pickupCode }} / {{ detail.deliveryCode }}</text></view>
          <view class="d-row"><text class="muted">骑手</text><text>{{ detail.riderName || '未派单' }}</text></view>
          <view class="d-row"><text class="muted">派单距离</text><text>{{ detail.grabDistance || '-' }} km</text></view>
          <view class="d-row"><text class="muted">金额</text><text class="price">¥{{ detail.fee.total.toFixed(2) }}</text></view>
          <view class="d-row" v-if="detail.review"><text class="muted">评价</text><text>{{ detail.review.stars }} 星 {{ detail.review.content }}</text></view>
          <view class="d-row" v-if="detail.cancelReason"><text class="muted">取消原因</text><text>{{ detail.cancelReason }}</text></view>
        </scroll-view>
        <view class="row gap12 mt16">
          <button class="btn btn-sm btn-ghost flex1" @click="changeStatus(detail)">修改状态</button>
          <button class="btn btn-sm btn-primary flex1" @click="detail = null">关闭</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'
import { statusText, formatTime } from '@/common/util.js'

export default {
  data() {
    return {
      filters: [
        { label: '全部', value: 'all' },
        { label: '待接单', value: 'pending' },
        { label: '配送中', value: 'doing' },
        { label: '已完成', value: 'completed' },
        { label: '已取消', value: 'cancelled' }
      ],
      status: 'all',
      keyword: '',
      list: [],
      total: 0,
      page: 1,
      size: 20,
      assignOrder: null,
      approvedRiders: [],
      detail: null
    }
  },
  onLoad() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
  },
  onShow() {
    if (isAdminLogin()) this.load()
  },
  methods: {
    statusText, formatTime,
    statusColor(s) {
      if (s === 'completed') return 'st-done'
      if (s === 'cancelled') return 'st-cancel'
      if (s === 'accepted' || s === 'picked') return 'st-doing'
      return 'st-pending'
    },
    async load() {
      try {
        const res = await adminCall('orders', {
          status: this.status, keyword: this.keyword, page: this.page
        }, { silent: true })
        this.list = res.list
        this.total = res.total
      } catch (e) {}
    },
    search() {
      this.page = 1
      this.load()
    },
    prev() {
      if (this.page <= 1) return
      this.page--
      this.load()
    },
    next() {
      this.page++
      this.load()
    },
    showDetail(o) {
      this.detail = o
    },
    async openAssign(o) {
      this.assignOrder = o
      try {
        const res = await adminCall('riders', { auditStatus: 'approved' }, { silent: true })
        this.approvedRiders = res.list
      } catch (e) {
        this.approvedRiders = []
      }
    },
    async doAssign(r) {
      try {
        const res = await adminCall('assignOrder', {
          orderId: this.assignOrder._id, riderId: r._id
        }, { loading: true })
        uni.showToast({ title: `已派给 ${r.name}（${res.distance}km）`, icon: 'none' })
        this.assignOrder = null
        this.load()
      } catch (e) {}
    },
    async cancel(o) {
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: '取消订单',
          content: `确定取消订单 ${o.orderNo} 吗？`,
          success: (r) => resolve(r.confirm)
        })
      })
      if (!ok) return
      try {
        await adminCall('cancelOrder', { orderId: o._id, reason: '管理员取消' }, { loading: true })
        this.load()
      } catch (e) {}
    },
    changeStatus(o) {
      const map = [
        { label: '待接单', value: 'pending' },
        { label: '已接单', value: 'accepted' },
        { label: '已取件', value: 'picked' },
        { label: '已完成', value: 'completed' },
        { label: '已取消', value: 'cancelled' }
      ]
      uni.showActionSheet({
        itemList: map.map((m) => m.label),
        success: async (res) => {
          const target = map[res.tapIndex]
          try {
            await adminCall('changeStatus', { orderId: o._id, status: target.value }, { loading: true })
            uni.showToast({ title: '状态已修改', icon: 'none' })
            this.detail = null
            this.load()
          } catch (e) {}
        }
      })
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.tr { display: flex; align-items: center; border-bottom: 1rpx solid #f2f4f8; }
.tr.th { border-bottom: 1rpx solid #eef0f5; }
.th .td { color: #8a94a6; font-size: 24rpx; }
.td { flex: 1; padding: 18rpx 8rpx; font-size: 24rpx; }
.op { color: #2b6cff; font-size: 24rpx; margin-right: 16rpx; }
.op.danger { color: #ff5a5f; }
.overlay {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex; align-items: center; justify-content: center; z-index: 99;
}
.panel { background: #fff; border-radius: 16rpx; padding: 28rpx; width: 92%; max-width: 820rpx; }
.rider-line {
  display: flex; align-items: center; padding: 18rpx 0;
  border-bottom: 1rpx solid #f2f4f8;
}
.d-row {
  display: flex; justify-content: space-between; gap: 20rpx;
  padding: 14rpx 0; font-size: 25rpx; border-bottom: 1rpx solid #f7f8fa;
}
</style>
