<template>
  <view class="page">
    <view class="hero">
      <view class="muted" style="color: rgba(255,255,255,0.8)">可提现余额（元）</view>
      <view class="amount">{{ data.balance.toFixed(2) }}</view>
      <view class="row gap16 mt16" style="color: rgba(255,255,255,0.85); font-size: 24rpx">
        <text>累计收入 ¥{{ data.totalIncome.toFixed(2) }}</text>
        <text>完成 {{ data.orderCount }} 单</text>
      </view>
    </view>

    <view class="card">
      <view class="title mb12">模拟提现</view>
      <view class="muted mb12">课程原型不对接真实支付，点击提现直接成功</view>
      <view class="row gap12">
        <input class="input flex1" v-model="amount" type="digit" placeholder="输入提现金额" />
        <button class="btn btn-primary btn-sm" style="width: 160rpx" @click="withdraw">全部提现</button>
      </view>
      <button class="btn btn-primary btn-block mt16" @click="doWithdraw">确认提现</button>
    </view>

    <view class="card">
      <view class="title mb12">收支明细</view>
      <view v-for="l in data.logs" :key="l._id" class="log-row">
        <view class="flex1">
          <view class="bold small">{{ l.remark }}</view>
          <view class="muted mt8">{{ formatTime(l.createdAt) }}</view>
        </view>
        <text :class="l.amount > 0 ? 'income' : 'expense'">
          {{ l.amount > 0 ? '+' : '' }}{{ l.amount.toFixed(2) }}
        </text>
      </view>
      <view class="empty" v-if="!data.logs.length" style="padding: 40rpx 0">暂无明细</view>
    </view>
  </view>
</template>

<script>
import { riderApi } from '@/common/api.js'
import { formatTime } from '@/common/util.js'

export default {
  data() {
    return {
      data: { balance: 0, totalIncome: 0, orderCount: 0, logs: [] },
      amount: ''
    }
  },
  onShow() {
    this.load()
  },
  methods: {
    formatTime,
    async load() {
      try {
        const res = await riderApi('wallet', {}, { silent: true })
        this.data = res
      } catch (e) {}
    },
    withdraw() {
      this.amount = String(this.data.balance)
    },
    async doWithdraw() {
      const amt = Number(this.amount)
      if (!amt || amt <= 0) return uni.showToast({ title: '请输入提现金额', icon: 'none' })
      try {
        const res = await riderApi('withdraw', { amount: amt }, { loading: true })
        uni.showToast({ title: '提现成功（模拟）', icon: 'success' })
        this.amount = ''
        this.load()
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.hero {
  margin: 0 -24rpx 20rpx; padding: 48rpx 40rpx;
  background: linear-gradient(150deg, #1b4fd8, #2b6cff); color: #fff;
}
.amount { font-size: 76rpx; font-weight: 700; margin-top: 12rpx; }
.log-row {
  display: flex; align-items: center; padding: 20rpx 0;
  border-bottom: 1rpx solid #f2f4f8;
}
.log-row:last-child { border-bottom: none; }
.income { color: #16a34a; font-weight: 600; }
.expense { color: #ff5a5f; font-weight: 600; }
</style>
