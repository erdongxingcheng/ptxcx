<template>
  <view class="page">
    <admin-nav current="complaints" />

    <view class="card">
      <view class="row gap12">
        <view
          v-for="f in filters"
          :key="f.value"
          class="chip"
          :class="{ 'chip-active': status === f.value }"
          @click="status = f.value; load()"
        >{{ f.label }}</view>
      </view>
    </view>

    <view class="card" v-for="c in list" :key="c._id">
      <view class="between">
        <view class="row gap8">
          <text class="tag tag-blue">{{ c.type }}</text>
          <text :class="c.status === 'done' ? 'tag tag-green' : 'tag tag-orange'">
            {{ c.status === 'done' ? '已处理' : '待处理' }}
          </text>
        </view>
        <text class="muted small">{{ formatTime(c.createdAt) }}</text>
      </view>

      <view class="content mt12">{{ c.content }}</view>

      <view class="imgs mt12" v-if="c.images && c.images.length">
        <image
          v-for="(img, i) in c.images"
          :key="i"
          :src="img"
          mode="aspectFill"
          class="img"
          @click="preview(img)"
        />
      </view>

      <view class="divider"></view>
      <view class="muted small">订单 {{ c.orderNo }} · 用户 {{ c.userPhone }} · 骑手 {{ c.riderName || '无' }}</view>

      <view class="row gap12 mt16" v-if="c.status !== 'done'">
        <button class="btn btn-sm btn-primary" @click="openHandle(c)">标记已处理</button>
      </view>
      <view class="muted small mt12" v-else>处理说明：{{ c.reply || '已处理' }}</view>
    </view>

    <view class="empty" v-if="!list.length">暂无工单</view>

    <view class="overlay" v-if="handling" @click="handling = null">
      <view class="panel" @click.stop>
        <view class="title mb12">处理工单</view>
        <view class="muted small mb12">{{ handling.content }}</view>
        <input class="input" v-model="reply" placeholder="处理说明（如：已联系双方协商，补偿 5 元券）" />
        <view class="row gap12 mt16">
          <button class="btn btn-sm btn-ghost flex1" @click="handling = null">取消</button>
          <button class="btn btn-sm btn-primary flex1" @click="submit">确认处理</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'
import { formatTime } from '@/common/util.js'

export default {
  data() {
    return {
      filters: [
        { label: '全部', value: '' },
        { label: '待处理', value: 'pending' },
        { label: '已处理', value: 'done' }
      ],
      status: '',
      list: [],
      handling: null,
      reply: ''
    }
  },
  onLoad() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
  },
  onShow() {
    if (isAdminLogin()) this.load()
  },
  methods: {
    formatTime,
    async load() {
      try {
        const res = await adminCall('complaints', { status: this.status }, { silent: true })
        this.list = res.list
      } catch (e) {}
    },
    preview(img) {
      uni.previewImage({ urls: [img] })
    },
    openHandle(c) {
      this.handling = c
      this.reply = '已联系双方核实，工单处理完成'
    },
    async submit() {
      try {
        await adminCall('handleComplaint', {
          complaintId: this.handling._id, reply: this.reply
        }, { loading: true })
        uni.showToast({ title: '已处理', icon: 'none' })
        this.handling = null
        this.load()
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.content {
  background: #f8faff; border-radius: 12rpx; padding: 20rpx;
  font-size: 26rpx; line-height: 1.6;
}
.imgs { display: flex; gap: 12rpx; flex-wrap: wrap; }
.img { width: 160rpx; height: 160rpx; border-radius: 10rpx; background: #f0f2f5; }
.overlay {
  position: fixed; left: 0; top: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex; align-items: center; justify-content: center; z-index: 99;
}
.panel { background: #fff; border-radius: 16rpx; padding: 28rpx; width: 90%; max-width: 680rpx; }
</style>
