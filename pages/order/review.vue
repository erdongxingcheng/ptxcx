<template>
  <view class="page">
    <view class="card center">
      <view class="title">本次配送体验如何？</view>
      <view class="stars mt24">
        <text
          v-for="n in 5"
          :key="n"
          class="star"
          :class="{ on: n <= stars }"
          @click="stars = n"
        >★</text>
      </view>
      <view class="muted mt12">{{ starText }}</view>
    </view>

    <view class="card">
      <textarea
        class="textarea"
        v-model="content"
        placeholder="说说骑手的服务（可选）"
        maxlength="200"
      />
      <view class="muted mt12" style="text-align: right">{{ content.length }}/200</view>
    </view>

    <button class="btn btn-primary btn-block" :loading="submitting" @click="submit">提交评价</button>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'

export default {
  data() {
    return { id: '', stars: 5, content: '', submitting: false }
  },
  computed: {
    starText() {
      return ['非常差', '较差', '一般', '满意', '非常满意'][this.stars - 1]
    }
  },
  onLoad(options) {
    this.id = options.id
  },
  methods: {
    async submit() {
      this.submitting = true
      try {
        await orderApi('review', {
          orderId: this.id, stars: this.stars, content: this.content
        }, { loading: true })
        uni.showToast({ title: '评价成功', icon: 'success' })
        setTimeout(() => uni.navigateBack(), 700)
      } catch (e) {} finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.stars { display: flex; justify-content: center; gap: 20rpx; }
.star { font-size: 64rpx; color: #e3e7ef; }
.star.on { color: #ff9f1c; }
</style>
