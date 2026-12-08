<template>
  <view class="chat-page">
    <view class="call-bar">
      <view class="flex1">
        <view class="bold">需要直接沟通？</view>
        <view class="muted small">与对方语音通话（演示模式，不产生话费）</view>
      </view>
      <button class="btn btn-sm btn-primary" @click="goCallPage">语音通话</button>
    </view>
    <scroll-view class="msg-list" scroll-y :scroll-into-view="intoView">
      <view class="muted center small" style="padding: 20rpx 0">
        模拟聊天（原型不接入真实即时通讯，消息存云数据库）
      </view>
      <view
        v-for="(m, i) in messages"
        :key="m._id || i"
        :id="'m' + i"
        class="msg-row"
        :class="{ mine: m.from === myRole }"
      >
        <view class="bubble">
          <view class="msg-name">{{ m.fromName }}</view>
          <view>{{ m.content }}</view>
          <view class="msg-time">{{ formatTime(m.createdAt) }}</view>
        </view>
      </view>
      <view class="empty" v-if="!messages.length">还没有消息，发一句试试</view>
      <view id="bottom"></view>
    </scroll-view>

    <view class="input-bar">
      <input
        class="input flex1"
        v-model="content"
        placeholder="输入消息…"
        confirm-type="send"
        @confirm="send"
      />
      <button class="btn btn-primary btn-sm" style="width: 140rpx" @click="send">发送</button>
    </view>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'
import { formatTime } from '@/common/util.js'
import { goCall, checkIncomingCall } from '@/common/call.js'

export default {
  data() {
    return {
      id: '',
      myRole: 'user',
      messages: [],
      content: '',
      intoView: '',
      timer: null,
      pollTick: 0,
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
    formatTime,
    startPolling() {
      if (this.timer) return
      this.timer = setInterval(() => this.load(true), 3000)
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
        const res = await orderApi('messages', { orderId: this.id }, { silent: true })
        this.messages = res.list || []
        this.myRole = res.role || 'user'
        if (!silent) this.scrollBottom()
        if (silent && this.messages.length) this.scrollBottom()
      } catch (e) {}
      // 复用本页已有的 3 秒轮询做来电检测，每 2 个周期查一次，不额外起定时器
      this.pollTick += 1
      if (this.pollTick % 2 === 0) {
        this.notifiedCallId = await checkIncomingCall(this.id, this.notifiedCallId)
      }
    },
    scrollBottom() {
      this.$nextTick(() => {
        this.intoView = ''
        setTimeout(() => { this.intoView = 'bottom' }, 50)
      })
    },
    async send() {
      const text = this.content.trim()
      if (!text) return
      this.content = ''
      try {
        await orderApi('sendMessage', { orderId: this.id, content: text }, { silent: false })
        await this.load()
        this.scrollBottom()
      } catch (e) {}
    }
  }
}
</script>

<style scoped>
.chat-page { display: flex; flex-direction: column; height: 100vh; background: #f5f7fb; }
.call-bar {
  display: flex; align-items: center; gap: 16rpx;
  padding: 18rpx 24rpx; background: #fff;
  border-bottom: 1rpx solid #eef0f5;
}
.msg-list { flex: 1; padding: 20rpx 24rpx 20rpx; box-sizing: border-box; }
.msg-row { display: flex; margin-bottom: 24rpx; }
.msg-row.mine { justify-content: flex-end; }
.bubble {
  max-width: 70%; background: #fff; border-radius: 16rpx;
  padding: 20rpx; font-size: 28rpx; line-height: 1.5;
  box-shadow: 0 2rpx 10rpx rgba(31, 35, 41, 0.04);
}
.mine .bubble { background: #2b6cff; color: #fff; }
.msg-name { font-size: 22rpx; opacity: 0.7; margin-bottom: 6rpx; }
.msg-time { font-size: 20rpx; opacity: 0.6; margin-top: 8rpx; text-align: right; }
.input-bar {
  display: flex; gap: 16rpx; align-items: center;
  padding: 16rpx 24rpx calc(16rpx + env(safe-area-inset-bottom));
  background: #fff; border-top: 1rpx solid #eef0f5;
}
</style>
