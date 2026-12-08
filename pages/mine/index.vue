<template>
  <view class="page mine">
    <view class="profile">
      <view class="row gap16">
        <view class="avatar">{{ user ? (user.nickname || 'U').slice(0, 1) : '登' }}</view>
        <view class="flex1">
          <view class="h1" style="font-size: 38rpx">{{ user ? user.nickname : '未登录' }}</view>
          <view class="sub mt8">{{ user ? user.phone : '点击右侧按钮登录' }}</view>
        </view>
        <button v-if="!user" class="btn btn-sm" style="background: #fff; color: #2b6cff" @click="goLogin">登录</button>
        <text v-else class="tag" style="background: rgba(255,255,255,0.2); color: #fff">{{ riderTag }}</text>
      </view>

      <view class="wallet-row">
        <view class="wallet-item" @click="showCoupons">
          <view class="wallet-num">¥{{ user ? user.balance : '0.00' }}</view>
          <view class="wallet-label">模拟余额</view>
        </view>
        <view class="wallet-item" @click="showCoupons">
          <view class="wallet-num">{{ couponCount }}</view>
          <view class="wallet-label">优惠券</view>
        </view>
        <view class="wallet-item" @click="goOrders('all')">
          <view class="wallet-num">{{ counts.completed || 0 }}</view>
          <view class="wallet-label">已完成订单</view>
        </view>
      </view>
    </view>

    <view class="card">
      <view class="menu" @click="goOrders('all')">
        <text class="menu-icon">🧾</text>
        <text class="flex1">我的订单</text>
        <text class="muted small">{{ (counts.pending || 0) + (counts.delivering || 0) }} 单进行中</text>
        <text class="arrow">›</text>
      </view>
      <view class="menu" @click="goOrders('complaint')">
        <text class="menu-icon">⚠️</text>
        <text class="flex1">投诉记录</text>
        <text class="arrow">›</text>
      </view>
      <view class="menu" @click="showCoupons">
        <text class="menu-icon">🎫</text>
        <text class="flex1">优惠券（模拟）</text>
        <text class="muted small">{{ couponCount }} 张可用</text>
        <text class="arrow">›</text>
      </view>
      <view class="menu" @click="goRider">
        <text class="menu-icon">🛵</text>
        <text class="flex1">骑手中心</text>
        <text class="muted small">{{ riderTag }}</text>
        <text class="arrow">›</text>
      </view>
      <view class="menu" @click="editCallPhone">
        <text class="menu-icon">📱</text>
        <text class="flex1">我的联系电话</text>
        <text class="muted small">{{ callPhoneText }}</text>
        <text class="arrow">›</text>
      </view>
      <view class="menu" @click="callService">
        <text class="menu-icon">☎️</text>
        <text class="flex1">联系客服</text>
        <text class="muted small">{{ servicePhone }}</text>
        <text class="arrow">›</text>
      </view>
    </view>

    <!-- #ifdef H5 -->
    <view class="card" @click="goAdmin">
      <view class="menu" style="border: none; padding: 0">
        <text class="menu-icon">🖥️</text>
        <text class="flex1">Web 管理后台</text>
        <text class="arrow">›</text>
      </view>
    </view>
    <!-- #endif -->

    <view class="card" v-if="user">
      <button class="btn btn-danger btn-block" @click="doLogout">退出登录</button>
      <view class="muted center small mt16">原型说明：账号、余额、订单均为模拟数据</view>
    </view>

    <!-- 设置联系电话弹窗 -->
    <view class="phone-mask" v-if="editing" @click="editing = false">
      <view class="phone-dialog" @click.stop>
        <view class="h1" style="font-size: 32rpx">我的联系电话</view>
        <view class="muted small mt8">
          订单通话时对方拨打此号码；留空则使用登录手机号{{ user ? ' ' + user.phone : '' }}
        </view>
        <input
          class="input mt16"
          type="number"
          maxlength="11"
          v-model="callPhoneInput"
          placeholder="11 位手机号，留空恢复默认"
        />
        <view class="row gap12 mt24">
          <button class="btn btn-ghost flex1" @click="editing = false">取消</button>
          <button class="btn btn-primary flex1" :loading="savingPhone" @click="saveCallPhone">保存</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { userApi, orderApi, riderApi, getToken, logout, getStoredUser } from '@/common/api.js'

export default {
  data() {
    return {
      user: null,
      rider: null,
      counts: {},
      coupons: [],
      servicePhone: '400-000-0000',
      editing: false,
      callPhoneInput: '',
      savingPhone: false
    }
  },
  computed: {
    couponCount() {
      return this.coupons.filter((c) => !c.used).length
    },
    riderTag() {
      if (!this.rider) return '未注册骑手'
      const map = { pending: '审核中', approved: this.rider.online ? '接单中' : '休息中', rejected: '审核未通过' }
      return map[this.rider.auditStatus] || ''
    },
    callPhoneText() {
      if (!this.user) return '登录后设置'
      return this.user.callPhone ? this.user.callPhone : '默认（登录手机号）'
    }
  },
  onShow() {
    this.user = getStoredUser()
    if (!getToken()) {
      this.rider = null
      this.coupons = []
      return
    }
    this.load()
  },
  methods: {
    async load() {
      try {
        const data = await userApi('profile', {}, { silent: true })
        this.user = data.user
        this.rider = data.rider
        uni.setStorageSync('pt_user', data.user)
        if (data.rider) uni.setStorageSync('pt_rider', data.rider)
      } catch (e) {}
      try {
        const res = await orderApi('list', { tab: 'all' }, { silent: true })
        this.counts = res.counts || {}
      } catch (e) {}
      try {
        this.coupons = await userApi('coupons', {}, { silent: true })
      } catch (e) {}
      try {
        const st = await riderApi('status', {}, { silent: true })
        this.servicePhone = st.config.servicePhone
      } catch (e) {}
    },
    goLogin() {
      uni.navigateTo({ url: '/pages/login/login' })
    },
    goOrders(tab) {
      if (!getToken()) return this.goLogin()
      uni.setStorageSync('order_tab', tab === 'complaint' ? 'complaint' : 'pending')
      uni.switchTab({ url: '/pages/order/list' })
    },
    goRider() {
      if (!getToken()) return this.goLogin()
      if (!this.rider) return uni.navigateTo({ url: '/pages/rider/register' })
      uni.navigateTo({ url: '/pages/rider/home' })
    },
    goAdmin() {
      uni.navigateTo({ url: '/pages/admin/login' })
    },
    showCoupons() {
      if (!this.coupons.length) return uni.showToast({ title: '暂无优惠券', icon: 'none' })
      const text = this.coupons.map((c) => `${c.used ? '【已使用】' : '【可用】'}${c.title}`).join('\n')
      uni.showModal({ title: '我的优惠券（模拟）', content: text, showCancel: false })
    },
    callService() {
      uni.showModal({
        title: '客服（模拟）',
        content: `课程原型不对接真实客服系统。\n客服电话：${this.servicePhone}`,
        showCancel: false
      })
    },
    async doLogout() {
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: '提示', content: '确定退出登录吗？',
          success: (r) => resolve(r.confirm)
        })
      })
      if (!ok) return
      logout()
      this.user = null
      this.rider = null
      uni.showToast({ title: '已退出', icon: 'none' })
      setTimeout(() => uni.switchTab({ url: '/pages/index/index' }), 500)
    },
    editCallPhone() {
      if (!this.user) {
        uni.showToast({ title: '请先登录', icon: 'none' })
        this.goLogin()
        return
      }
      this.callPhoneInput = this.user.callPhone || ''
      this.editing = true
    },
    async saveCallPhone() {
      if (this.savingPhone) return
      const p = String(this.callPhoneInput || '').trim()
      if (p && !/^1[3-9]\d{9}$/.test(p)) {
        uni.showToast({ title: '须为 1[3-9] 开头的 11 位手机号', icon: 'none' })
        return
      }
      this.savingPhone = true
      try {
        const data = await userApi('updateProfile', { callPhone: p }, { loading: true })
        this.user = Object.assign({}, this.user, { callPhone: p })
        uni.setStorageSync('pt_user', this.user)
        this.editing = false
        uni.showToast({ title: p ? '已保存' : '已恢复默认号码', icon: 'none' })
      } catch (e) {
      } finally {
        this.savingPhone = false
      }
    }
  }
}
</script>

<style scoped>
.mine { padding-top: 0; }
.profile {
  margin: 0 -24rpx 20rpx; padding: 40rpx;
  background: linear-gradient(150deg, #2b6cff, #5b93ff);
  color: #fff;
}
.profile .h1 { color: #fff; }
.sub { font-size: 24rpx; opacity: 0.85; }
.avatar {
  width: 110rpx; height: 110rpx; border-radius: 50%;
  background: rgba(255, 255, 255, 0.22); color: #fff;
  text-align: center; line-height: 110rpx; font-size: 44rpx; font-weight: 600;
  border: 3rpx solid rgba(255, 255, 255, 0.5);
}
.wallet-row {
  display: flex; margin-top: 32rpx;
  background: rgba(255, 255, 255, 0.14); border-radius: 16rpx; padding: 24rpx 0;
}
.wallet-item { flex: 1; text-align: center; }
.wallet-num { font-size: 36rpx; font-weight: 700; }
.wallet-label { font-size: 22rpx; opacity: 0.85; margin-top: 4rpx; }
.menu {
  display: flex; align-items: center; gap: 16rpx;
  padding: 26rpx 0; border-bottom: 1rpx solid #f2f4f8;
}
.menu:last-child { border-bottom: none; }
.menu-icon { font-size: 34rpx; }
.arrow { color: #c0c6d2; font-size: 36rpx; }
.phone-mask {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.45); z-index: 999;
  display: flex; align-items: center; justify-content: center;
}
.phone-dialog {
  width: 580rpx; background: #fff; border-radius: 20rpx; padding: 40rpx 36rpx;
}
</style>
