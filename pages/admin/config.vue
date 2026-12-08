<template>
  <view class="page">
    <admin-nav current="config" />

    <view class="card">
      <view class="title mb8">区域与计价配置</view>
      <view class="muted">修改后立即生效，所有云函数每次请求都会重新读取配置，无需重启或改代码</view>
    </view>

    <view class="card">
      <view class="title mb12">派单与配送范围</view>
      <view class="field">
        <text class="field-label">接单半径</text>
        <input class="input flex1" v-model="form.defaultRadius" type="digit" placeholder="3" />
        <text class="muted small" style="margin-left: 12rpx">km</text>
      </view>
      <view class="field">
        <text class="field-label">最大里程</text>
        <input class="input flex1" v-model="form.maxDistance" type="digit" placeholder="10" />
        <text class="muted small" style="margin-left: 12rpx">km</text>
      </view>
      <view class="muted small mt12">
        · 接单半径：骑手 → 取件点，超出则不展示、不可抢单（后端围栏 + 抢单二次校验）
      </view>
      <view class="muted small mt8">
        · 最大里程：取件点 → 收货点，超出的订单禁止提交（后端下单校验）
      </view>
    </view>

    <view class="card">
      <view class="title mb12">计价规则</view>
      <view class="field">
        <text class="field-label">起步价</text>
        <input class="input flex1" v-model="form.startFee" type="digit" placeholder="5" />
        <text class="muted small" style="margin-left: 12rpx">元</text>
      </view>
      <view class="field">
        <text class="field-label">含里程</text>
        <input class="input flex1" v-model="form.includeKm" type="digit" placeholder="2" />
        <text class="muted small" style="margin-left: 12rpx">km</text>
      </view>
      <view class="field">
        <text class="field-label">每公里</text>
        <input class="input flex1" v-model="form.pricePerKm" type="digit" placeholder="1.5" />
        <text class="muted small" style="margin-left: 12rpx">元/km</text>
      </view>
      <view class="field">
        <text class="field-label">加急费</text>
        <input class="input flex1" v-model="form.urgentFee" type="digit" placeholder="3" />
        <text class="muted small" style="margin-left: 12rpx">元</text>
      </view>
      <view class="fee-demo mt12">
        示例：配送 5 km、普通单 = {{ form.startFee || 0 }} + (5 - {{ form.includeKm || 0 }}) × {{ form.pricePerKm || 0 }}
        = ¥{{ demoFee }}
      </view>
    </view>

    <view class="card">
      <view class="title mb12">其他</view>
      <view class="field">
        <text class="field-label">默认城市</text>
        <input class="input flex1" v-model="form.city" placeholder="北京" />
      </view>
      <view class="field">
        <text class="field-label">高德 Key</text>
        <input class="input flex1" v-model="form.amapKey" placeholder="留空则使用内置演示地点库" />
      </view>
      <view class="field">
        <text class="field-label">客服电话</text>
        <input class="input flex1" v-model="form.servicePhone" placeholder="400-000-0000" />
      </view>
      <view class="muted small mt12">
        高德 Web 服务 Key 可留空：留空时选点页使用内置演示地点（北京 10 个地标），课程演示更稳定
      </view>
    </view>

    <view class="card">
      <view class="title mb12">通话设置</view>
      <view class="field">
        <text class="field-label">真实通话</text>
        <view class="row gap12 flex1">
          <button class="btn btn-sm" :class="form.realCallEnabled ? 'btn-primary' : 'btn-ghost'" @click="form.realCallEnabled = 1">开启</button>
          <button class="btn btn-sm" :class="!form.realCallEnabled ? 'btn-primary' : 'btn-ghost'" @click="form.realCallEnabled = 0">关闭（推荐）</button>
        </view>
      </view>
      <view class="field">
        <text class="field-label">统一转接号</text>
        <input class="input flex1" v-model="form.realCallPhone" placeholder="留空则拨对方注册手机号" />
      </view>
      <view class="muted small mt12">
        · 默认关闭：通话全程为页面内演示（云端状态机驱动两端），不调起系统拨号盘
      </view>
      <view class="muted small mt8">
        · 开启后：通话页可直接拨打「对方注册的手机号」（走系统电话、运营商语音）；上方填写统一转接号则一律拨该号码
      </view>
      <view class="muted small mt8">
        · ⚠️ 演示账号（138/139 开头的种子号）是虚构号码，开启后请用双方真实手机号登录再互拨
      </view>
      <view class="muted small mt8">
        · 真实产品应接入隐私号（AXB 中间号）保护双方号码，本项目按要求不实现
      </view>
    </view>

    <button class="btn btn-primary btn-block" :loading="saving" @click="save">保存配置</button>
  </view>
</template>

<script>
import { adminCall, isAdminLogin } from '@/common/api.js'

export default {
  data() {
    return {
      form: {
        defaultRadius: 3, maxDistance: 10, startFee: 5, includeKm: 2,
        pricePerKm: 1.5, urgentFee: 3, city: '北京', amapKey: '', servicePhone: '400-000-0000',
        realCallEnabled: 0, realCallPhone: ''
      },
      saving: false
    }
  },
  computed: {
    demoFee() {
      const start = Number(this.form.startFee) || 0
      const inc = Number(this.form.includeKm) || 0
      const per = Number(this.form.pricePerKm) || 0
      const fee = start + Math.max(0, 5 - inc) * per
      return fee.toFixed(2)
    }
  },
  onShow() {
    if (!isAdminLogin()) return uni.reLaunch({ url: '/pages/admin/login' })
    this.load()
  },
  methods: {
    async load() {
      try {
        const res = await adminCall('getConfig', {}, { silent: true })
        this.form = {
          defaultRadius: res.defaultRadius, maxDistance: res.maxDistance,
          startFee: res.startFee, includeKm: res.includeKm,
          pricePerKm: res.pricePerKm, urgentFee: res.urgentFee,
          city: res.city, amapKey: res.amapKey || '', servicePhone: res.servicePhone,
          realCallEnabled: res.realCallEnabled ? 1 : 0,
          realCallPhone: res.realCallPhone || ''
        }
      } catch (e) {}
    },
    async save() {
      this.saving = true
      try {
        const payload = {}
        const stringKeys = ['city', 'amapKey', 'servicePhone', 'realCallPhone']
        Object.keys(this.form).forEach((k) => {
          payload[k] = stringKeys.includes(k) ? this.form[k] : Number(this.form[k])
        })
        await adminCall('saveConfig', payload, { loading: true })
        uni.showToast({ title: '配置已保存并生效', icon: 'none' })
        this.load()
      } catch (e) {} finally {
        this.saving = false
      }
    }
  }
}
</script>

<style scoped>
.page { padding-top: 0; }
.fee-demo {
  background: #f8faff; border-radius: 12rpx; padding: 20rpx;
  font-size: 24rpx; color: #2b6cff;
}
</style>
