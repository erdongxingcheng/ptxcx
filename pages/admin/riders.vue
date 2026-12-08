<template>
  <view class="page">
    <admin-nav current="riders" />

    <view class="card">
      <view class="row gap12 wrap">
        <view
          v-for="f in filters"
          :key="f.value"
          class="chip"
          :class="{ 'chip-active': auditStatus === f.value }"
          @click="auditStatus = f.value; load()"
        >{{ f.label }}</view>
      </view>
      <view class="row gap12 mt16">
        <input class="input flex1" v-model="keyword" placeholder="按姓名搜索" @confirm="load" />
        <button class="btn btn-primary btn-sm" style="width: 140rpx" @click="load">搜索</button>
      </view>
    </view>

    <view class="card">
      <view class="between mb12">
        <view class="title">骑手列表</view>
        <text class="muted small">共 {{ list.length }} 人</text>
      </view>

      <view class="tr th">
        <view class="td">骑手</view>
        <view class="td">审核状态</view>
        <view class="td">接单状态</view>
        <view class="td">位置</view>
        <view class="td">半径</view>
        <view class="td" style="flex: 1.5">操作</view>
      </view>

      <view class="tr" v-for="r in list" :key="r._id">
        <view class="td">
          <view class="bold">{{ r.name }}</view>
          <view class="muted" style="font-size: 22rpx">{{ r.phone }}</view>
        </view>
        <view class="td">
          <text :class="auditTag(r.auditStatus)">{{ auditText(r.auditStatus) }}</text>
        </view>
        <view class="td">
          <text :class="r.online ? 'tag tag-green' : 'tag tag-gray'">{{ r.online ? '在线' : '休息' }}</text>
          <view class="muted" style="font-size: 20rpx" v-if="r.online && !r.locationFresh">位置失联</view>
        </view>
        <view class="td" style="flex: 1.2">
          <view class="small">{{ r.locationText }}</view>
          <view class="muted" style="font-size: 20rpx">{{ r.locationFresh ? '定位正常' : '定位过期' }}</view>
        </view>
        <view class="td">{{ r.radius }} km</view>
        <view class="td" style="flex: 1.5">
          <block v-if="r.auditStatus === 'pending'">
            <text class="op" @click="audit(r, true)">通过</text>
            <text class="op danger" @click="audit(r, false)">驳回</text>
          </block>
          <text class="op" @click="openPenalty(r)">奖惩</text>
        </view>
      </view>

      <view class="empty" v-if="!list.length" style="padding: 60rpx 0">暂无骑手</view>
    </view>

    <view class="card explain">
      <view class="bold mb8">说明</view>
      <view class="muted">· 审核通过后骑手才能上线接单</view>
      <view class="muted mt8">· 位置为骑手端每 30 秒上报的实时坐标，超过 5 分钟判定失联</view>
      <view class="muted mt8">· 奖惩为模拟操作，奖励加余额、罚款扣余额</view>
    </view>

    <!-- 奖惩浮层 -->
    <view class="overlay" v-if="penaltyRider" @click="penaltyRider = null">
      <view class="panel" @click.stop>
        <view class="title mb12">骑手奖惩 · {{ penaltyRider.name }}</view>
        <view class="row gap12">
          <view class="chip" :class="{ 'chip-active': penalty.type === 'reward' }" @click="penalty.type = 'reward'">奖励</view>
          <view class="chip" :class="{ 'chip-active': penalty.type === 'penalty' }" @click="penalty.type = 'penalty'">罚款</view>
        </view>
        <input class="input mt16" v-model="penalty.amount" type="digit" placeholder="金额（元）" />
        <input class="input mt12" v-model="penalty.reason" placeholder="原因，例如：超时送达 / 服务优秀" />
        <view class="row gap12 mt16">
          <button class="btn btn-sm btn-ghost flex1" @click="penaltyRider = null">取消</button>
          <button class="btn btn-sm btn-primary flex1" @click="submitPenalty">提交</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'

export default {
  data() {
    return {
      filters: [
        { label: '全部', value: '' },
        { label: '待审核', value: 'pending' },
        { label: '已通过', value: 'approved' },
        { label: '已驳回', value: 'rejected' }
      ],
      auditStatus: '',
      keyword: '',
      list: [],
      penaltyRider: null,
      penalty: { type: 'reward', amount: '', reason: '' }
    }
  },
  onLoad() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
  },
  onShow() {
    if (isAdminLogin()) this.load()
  },
  methods: {
    auditText(s) {
      return { pending: '待审核', approved: '已通过', rejected: '已驳回' }[s] || s
    },
    auditTag(s) {
      return { pending: 'tag tag-orange', approved: 'tag tag-green', rejected: 'tag tag-red' }[s] || 'tag'
    },
    async load() {
      try {
        const res = await adminCall('riders', {
          auditStatus: this.auditStatus, keyword: this.keyword
        }, { silent: true })
        this.list = res.list
      } catch (e) {}
    },
    async audit(r, pass) {
      const ok = await new Promise((resolve) => {
        uni.showModal({
          title: pass ? '审核通过' : '驳回申请',
          content: pass ? `确认通过骑手 ${r.name} 的入驻申请？` : `确认驳回骑手 ${r.name} 的申请？`,
          success: (res) => resolve(res.confirm)
        })
      })
      if (!ok) return
      try {
        await adminCall('auditRider', {
          riderId: r._id, pass, remark: pass ? '资料齐全' : '资料不清晰，请重新提交'
        }, { loading: true })
        uni.showToast({ title: pass ? '已通过' : '已驳回', icon: 'none' })
        this.load()
      } catch (e) {}
    },
    openPenalty(r) {
      this.penaltyRider = r
      this.penalty = { type: 'reward', amount: '', reason: '' }
    },
    async submitPenalty() {
      if (!this.penalty.amount || Number(this.penalty.amount) <= 0) {
        return uni.showToast({ title: '请输入金额', icon: 'none' })
      }
      try {
        await adminCall('riderPenalty', {
          riderId: this.penaltyRider._id,
          type: this.penalty.type,
          amount: Number(this.penalty.amount),
          reason: this.penalty.reason
        }, { loading: true })
        uni.showToast({ title: '已记录', icon: 'none' })
        this.penaltyRider = null
        this.load()
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.tr { display: flex; align-items: center; border-bottom: 1rpx solid #f2f4f8; }
.tr.th { border-bottom: 1rpx solid #eef0f5; }
.th .td { color: #8a94a6; font-size: 24rpx; }
.td { flex: 1; padding: 20rpx 8rpx; font-size: 25rpx; }
.op { color: #2b6cff; font-size: 24rpx; margin-right: 20rpx; }
.op.danger { color: #ff5a5f; }
.explain { background: #f8faff; }
.overlay {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex; align-items: center; justify-content: center; z-index: 99;
}
.panel { background: #fff; border-radius: 16rpx; padding: 28rpx; width: 88%; max-width: 640rpx; }
</style>
