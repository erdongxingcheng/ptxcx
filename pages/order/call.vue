<template>
  <view class="page call-page">
    <view class="call-head">
      <view class="sub">订单 {{ orderNo || '—' }}</view>
      <view class="h1">{{ peer ? peer.name : '语音通话' }}</view>
      <view class="sub mt8">{{ peerLabel }} · {{ peer ? peer.phoneMasked : '—' }}</view>
      <view class="sub mt8" v-if="realCallEnabled">真实通话已开启，可直接拨打对方手机号</view>
      <view class="sub mt8" v-else>号码由服务端按订单解析（对方可在「我的」设置联系电话）</view>
    </view>

    <!-- 通话状态舞台 -->
    <view class="card stage">
      <view class="avatar-wrap" :class="phase">
        <view class="avatar">{{ peer ? peer.name.slice(0, 1) : '通' }}</view>
        <view class="pulse" v-if="phase === 'calling' || phase === 'incoming'"></view>
      </view>
      <view class="stage-title">{{ stageTitle }}</view>
      <view class="muted center mt8">{{ stageSub }}</view>
      <view class="timer" v-if="phase === 'connected'">{{ durationText }}</view>
      <view class="mode-tag" :class="active && active.mode === 'real' ? 'tag-orange' : 'tag-blue'">
        {{ modeText }}
      </view>
      <view class="last-result" v-if="lastResult">{{ lastResult }}</view>
    </view>

    <!-- 操作区 -->
    <view class="actions">
      <block v-if="phase === 'incoming'">
        <button class="btn btn-danger btn-block" @click="hangup(true)">拒绝</button>
        <button class="btn btn-primary btn-block mt16" :disabled="busy" @click="answer">接听</button>
      </block>
      <block v-else-if="phase === 'calling'">
        <view class="muted center mb12">等待对方接听，60 秒未接自动记为未接</view>
        <button class="btn btn-danger btn-block" :disabled="busy" @click="hangup(false)">取消呼叫</button>
      </block>
      <block v-else-if="phase === 'connected'">
        <view class="muted center mb12" v-if="active && active.mode === 'real'">
          已拨出系统电话，通话结束后返回本页保存记录（时长为参考值）
        </view>
        <view class="muted center mb12" v-else>通话已在云端接通，双方页面同步计时</view>
        <button class="btn btn-danger btn-block" :disabled="busy" @click="hangup(false)">
          {{ active && active.mode === 'real' ? '通话结束，保存记录' : '挂断' }}
        </button>
      </block>
      <block v-else>
        <button
          v-if="realCallEnabled"
          class="btn btn-primary btn-block"
          :disabled="busy"
          @click="startCall('real')"
        >
          📞 拨打电话 {{ dialNumber }}
        </button>
        <button v-else class="btn btn-primary btn-block" :disabled="busy" @click="startCall('demo')">
          呼叫{{ peerLabel }}
        </button>
        <button
          v-if="realCallEnabled"
          class="btn btn-ghost btn-block mt16"
          :disabled="busy"
          @click="startCall('demo')"
        >
          演示通话（不打电话）
        </button>
        <view class="muted small center mt16" v-if="!realCallEnabled">
          真实电话默认关闭，避免误拨演示账号的虚拟号；可在管理后台「平台配置」开启
        </view>
        <view class="muted small center mt8">
          演示通话由云端记录驱动：一端呼叫，另一端会收到来电弹窗
        </view>
      </block>
    </view>

    <!-- 本单通话记录 -->
    <view class="card">
      <view class="title mb12">本单通话记录</view>
      <view v-if="!history.length" class="empty">暂无通话记录</view>
      <view v-for="(c, i) in history" :key="c._id || i" class="log-row">
        <view class="flex1">
          <view class="bold">{{ c.callerName }} → {{ c.calleeName }}</view>
          <view class="muted small mt8">{{ formatTime(c.createdAt) }} · {{ callStatusText(c.status) }}</view>
        </view>
        <text class="tag" :class="c.status === 'ended' ? 'tag-green' : 'tag-gray'">
          {{ c.duration ? formatDuration(c.duration) : '—' }}
        </text>
      </view>
    </view>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'
import { formatTime } from '@/common/util.js'
import { formatDuration } from '@/common/call.js'

export default {
  data() {
    return {
      id: '',
      orderNo: '',
      orderStatus: '',
      me: null,
      peer: null,
      myRole: 'user',
      incoming: null,
      active: null,
      history: [],
      realCallEnabled: false,
      realCallPhone: '',
      realPhone: '',
      serverOffset: 0,
      seconds: 0,
      lastResult: '',
      busy: false,
      poller: null,
      ticker: null
    }
  },
  computed: {
    peerLabel() {
      return this.myRole === 'rider' ? '客户' : '骑手'
    },
    phase() {
      if (this.incoming) return 'incoming'
      if (this.active && this.active.status === 'connected') return 'connected'
      if (this.active && this.active.status === 'ringing') return 'calling'
      return 'idle'
    },
    stageTitle() {
      const map = {
        incoming: '对方来电',
        calling: '正在呼叫…',
        connected: '通话中',
        idle: '准备就绪'
      }
      return map[this.phase]
    },
    stageSub() {
      if (this.phase === 'incoming') return `${this.incoming.callerName} 邀请你语音通话`
      if (this.phase === 'calling') return `正在呼叫 ${this.peer ? this.peer.name : this.peerLabel}`
      if (this.phase === 'connected') {
        return this.active && this.active.mode === 'real'
          ? '系统电话已拨出 · 计时自拨出起（参考值）'
          : '通话状态由云端 call_logs 同步'
      }
      return `可与本单${this.peerLabel}发起语音通话`
    },
    modeText() {
      return this.active && this.active.mode === 'real' ? '真实电话 · 运营商语音' : '演示通话（不产生话费）'
    },
    dialNumber() {
      return this.realPhone || this.realCallPhone || '—'
    },
    durationText() {
      return formatDuration(this.seconds)
    }
  },
  onLoad(options) {
    this.id = options.id || ''
    this.load(true)
  },
  onShow() {
    this.startTimers()
  },
  onHide() {
    this.stopTimers()
  },
  onUnload() {
    this.stopTimers()
  },
  methods: {
    formatTime,
    formatDuration,
    callStatusText(s) {
      return { ended: '已接通', missed: '未接听', rejected: '已拒绝' }[s] || s
    },
    startTimers() {
      this.stopTimers()
      // 3 秒轮询云端状态（light 模式，只查进行中通话，省数据库读）
      this.poller = setInterval(() => this.load(false), 3000)
      // 1 秒刷新本地计时；时长基准是后端 connectedAt，用 serverOffset 校准时钟差
      this.ticker = setInterval(() => {
        if (this.phase === 'connected' && this.active && this.active.connectedAt) {
          this.seconds = Math.max(0, Math.floor(
            (Date.now() - this.serverOffset - Number(this.active.connectedAt)) / 1000
          ))
        }
      }, 1000)
    },
    stopTimers() {
      if (this.poller) clearInterval(this.poller)
      if (this.ticker) clearInterval(this.ticker)
      this.poller = null
      this.ticker = null
    },
    applyState(res, full) {
      const prevKey = this.active ? `${this.active._id}:${this.active.status}` : ''
      this.serverOffset = Date.now() - Number(res.serverNow || Date.now())
      this.incoming = res.incoming || null
      this.active = res.active || null
      this.realCallEnabled = !!res.realCallEnabled
      this.realCallPhone = res.realCallPhone || ''

      if (full) {
        this.me = res.me || null
        this.peer = res.peer || null
        this.myRole = res.myRole || 'user'
        this.orderNo = res.orderNo || ''
        this.orderStatus = res.orderStatus || ''
        this.history = res.history || []
        this.realPhone = (res.peer && res.peer.realPhone) || ''
      }

      if (this.phase === 'connected' && this.active && this.active.connectedAt) {
        this.seconds = Math.max(0, Math.floor(
          (Date.now() - this.serverOffset - Number(this.active.connectedAt)) / 1000
        ))
      }

      // 状态发生跳变（接通 / 挂断 / 被叫方接听）时补一次全量，刷新历史记录
      const nowKey = this.active ? `${this.active._id}:${this.active.status}` : ''
      if (!full && prevKey !== nowKey) this.load(true)
    },
    async load(full = true) {
      try {
        const res = await orderApi('callState', { orderId: this.id, light: !full }, { silent: true })
        this.applyState(res, full)
      } catch (e) {
        if (full && e && e.msg) uni.showToast({ title: e.msg, icon: 'none', duration: 2500 })
      }
    },
    async startCall(mode) {
      if (this.busy) return
      this.busy = true
      this.lastResult = ''
      try {
        const res = await orderApi('startCall', { orderId: this.id, mode }, { loading: true })
        if (mode === 'real') {
          const phone = String((res && res.peerPhone) || this.dialNumber || '')
          // #ifndef H5
          if (phone && phone !== '—') {
            uni.makePhoneCall({
              phoneNumber: phone,
              success: () => {
                this.lastResult = '已拨出系统电话，通话结束后请回来保存记录'
              },
              fail: () => {
                uni.showToast({ title: '已取消拨号，可点「保存记录」或取消', icon: 'none', duration: 2500 })
              }
            })
          }
          // #endif
          // #ifdef H5
          if (phone && phone !== '—') {
            uni.showModal({
              title: 'H5 端无法直接拨号',
              content: `请在手机上拨打 ${phone}`,
              showCancel: false
            })
          }
          // #endif
        }
        await this.load(true)
      } catch (e) {
      } finally {
        this.busy = false
      }
    },
    async answer() {
      if (this.busy || !this.incoming) return
      this.busy = true
      this.lastResult = ''
      try {
        await orderApi('answerCall', { callId: this.incoming._id }, { loading: true })
        await this.load(true)
      } catch (e) {
      } finally {
        this.busy = false
      }
    },
    async hangup(reject) {
      const call = this.active || this.incoming
      if (this.busy || !call) return
      this.busy = true
      try {
        const res = await orderApi('endCall', {
          callId: call._id, reject: !!reject
        }, { loading: true })
        if (reject) this.lastResult = '已拒绝来电'
        else if (res && res.duration) this.lastResult = `通话结束 · ${formatDuration(res.duration)}`
        else this.lastResult = '通话已取消'
        await this.load(true)
      } catch (e) {
      } finally {
        this.busy = false
      }
    }
  }
}
</script>

<style scoped>
.call-page { padding-top: 0; padding-bottom: 40rpx; }
.call-head {
  margin: 0 -24rpx 20rpx; padding: 36rpx 40rpx 44rpx;
  background: linear-gradient(150deg, #1b4fd8, #2b6cff);
  color: #fff;
}
.call-head .h1 { color: #fff; margin-top: 10rpx; }
.sub { font-size: 24rpx; opacity: 0.85; }
.stage { text-align: center; padding: 40rpx 24rpx 32rpx; }
.avatar-wrap { position: relative; display: inline-block; margin-bottom: 24rpx; }
.avatar {
  width: 150rpx; height: 150rpx; line-height: 150rpx; border-radius: 50%;
  background: #eaf1ff; color: #2b6cff; font-size: 56rpx; font-weight: 700;
  text-align: center;
}
.avatar-wrap.calling .avatar,
.avatar-wrap.incoming .avatar { background: #fff3e0; color: #f59e0b; }
.avatar-wrap.connected .avatar { background: #e9f9ef; color: #16a34a; }
.pulse {
  position: absolute; left: 50%; top: 50%; width: 190rpx; height: 190rpx;
  margin: -95rpx 0 0 -95rpx; border-radius: 50%;
  border: 2rpx solid #f59e0b; opacity: 0.5;
  animation: breathe 1.6s ease-in-out infinite;
}
@keyframes breathe {
  0%, 100% { transform: scale(0.9); opacity: 0.5; }
  50% { transform: scale(1.12); opacity: 0.12; }
}
.stage-title { font-size: 38rpx; font-weight: 600; }
.timer { font-size: 60rpx; font-weight: 700; color: #16a34a; margin-top: 16rpx; letter-spacing: 4rpx; }
.mode-tag { display: inline-block; margin-top: 20rpx; padding: 8rpx 20rpx; border-radius: 999rpx; font-size: 22rpx; }
.last-result {
  margin-top: 20rpx; background: #f8faff; border-radius: 12rpx;
  padding: 16rpx; font-size: 26rpx; color: #2b6cff;
}
.actions { margin: 24rpx 0; }
.log-row { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 0; border-bottom: 1rpx solid #eef0f5; }
.log-row:last-child { border-bottom: none; }
</style>
