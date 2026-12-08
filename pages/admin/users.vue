<template>
  <view class="page">
    <admin-nav current="users" />

    <view class="card">
      <view class="row gap12">
        <input class="input flex1" v-model="keyword" placeholder="按手机号 / 昵称搜索" @confirm="search" />
        <button class="btn btn-primary btn-sm" style="width: 140rpx" @click="search">搜索</button>
      </view>
    </view>

    <view class="card">
      <view class="between mb12">
        <view class="title">用户列表</view>
        <text class="muted small">共 {{ total }} 人</text>
      </view>

      <view class="tr th">
        <view class="td" style="flex: 1.2">手机号</view>
        <view class="td">昵称</view>
        <view class="td">余额</view>
        <view class="td">角色</view>
        <view class="td">状态</view>
        <view class="td" style="flex: 1.4">操作</view>
      </view>

      <view class="tr" v-for="u in list" :key="u._id">
        <view class="td" style="flex: 1.2">{{ u.phone }}</view>
        <view class="td">{{ u.nickname }}</view>
        <view class="td">¥{{ u.balance.toFixed(2) }}</view>
        <view class="td">{{ u.roles.join('/') }}</view>
        <view class="td">
          <text :class="u.status === 1 ? 'tag tag-green' : 'tag tag-red'">
            {{ u.status === 1 ? '正常' : '冻结' }}
          </text>
        </view>
        <view class="td" style="flex: 1.4">
          <text class="op" @click="viewOrders(u)">订单</text>
          <text class="op" :class="{ danger: u.status === 1 }" @click="toggle(u)">
            {{ u.status === 1 ? '冻结' : '启用' }}
          </text>
        </view>
      </view>

      <view class="empty" v-if="!list.length" style="padding: 60rpx 0">暂无用户</view>

      <view class="row gap12 mt16" style="justify-content: center">
        <button class="btn btn-sm btn-ghost" :disabled="page <= 1" @click="prev">上一页</button>
        <text class="muted small">第 {{ page }} 页</text>
        <button class="btn btn-sm btn-ghost" :disabled="list.length < 20" @click="next">下一页</button>
      </view>
    </view>

    <!-- 用户订单浮层 -->
    <view class="overlay" v-if="showOrders" @click="showOrders = false">
      <view class="panel" @click.stop>
        <view class="between mb12">
          <view class="title">{{ currentUser.nickname }} 的订单</view>
          <text class="muted" @click="showOrders = false">关闭</text>
        </view>
        <scroll-view scroll-y style="max-height: 60vh">
          <view v-for="o in userOrders" :key="o._id" class="order-line">
            <view class="between">
              <text class="small bold">{{ o.orderNo }}</text>
              <text class="small" :class="statusColor(o.status)">{{ statusText(o.status) }}</text>
            </view>
            <view class="muted small mt8">{{ o.pickup.name }} → {{ o.delivery.name }} · ¥{{ o.fee.total.toFixed(2) }}</view>
            <view class="muted small mt8">{{ formatTime(o.createdAt) }}</view>
          </view>
          <view class="empty" v-if="!userOrders.length" style="padding: 40rpx 0">该用户暂无订单</view>
        </scroll-view>
      </view>
    </view>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'
import { formatTime, statusText } from '@/common/util.js'

export default {
  data() {
    return {
      keyword: '',
      list: [],
      total: 0,
      page: 1,
      showOrders: false,
      currentUser: {},
      userOrders: []
    }
  },
  onLoad() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
  },
  onShow() {
    if (isAdminLogin()) this.load()
  },
  methods: {
    formatTime, statusText,
    statusColor(s) {
      if (s === 'completed') return 'st-done'
      if (s === 'cancelled') return 'st-cancel'
      if (s === 'accepted' || s === 'picked') return 'st-doing'
      return 'st-pending'
    },
    async load() {
      try {
        const res = await adminCall('users', { keyword: this.keyword, page: this.page }, { silent: true })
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
    async toggle(u) {
      const next = u.status === 1 ? 0 : 1
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: '确认操作',
          content: `确定要${next === 0 ? '冻结' : '启用'}用户 ${u.phone} 吗？`,
          success: (r) => resolve(r.confirm)
        })
      })
      if (!ok) return
      try {
        await adminCall('toggleUser', { userId: u._id, status: next }, { loading: true })
        uni.showToast({ title: '已更新', icon: 'none' })
        this.load()
      } catch (e) {}
    },
    async viewOrders(u) {
      this.currentUser = u
      this.showOrders = true
      try {
        const res = await adminCall('userOrders', { userId: u._id }, { silent: true })
        this.userOrders = res.list
      } catch (e) {
        this.userOrders = []
      }
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.tr { display: flex; align-items: center; border-bottom: 1rpx solid #f2f4f8; }
.tr.th { border-bottom: 1rpx solid #eef0f5; }
.th .td { color: #8a94a6; font-size: 24rpx; font-weight: 500; }
.td { flex: 1; padding: 20rpx 8rpx; font-size: 25rpx; word-break: break-all; }
.op { color: #2b6cff; font-size: 24rpx; margin-right: 20rpx; }
.op.danger { color: #ff5a5f; }
.overlay {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex; align-items: center; justify-content: center; z-index: 99;
}
.panel { background: #fff; border-radius: 16rpx; padding: 28rpx; width: 90%; max-width: 760rpx; }
.order-line { padding: 18rpx 0; border-bottom: 1rpx solid #f2f4f8; }
</style>
