<template>
  <view class="page">
    <view class="card" v-if="order">
      <view class="between">
        <view class="bold">订单 {{ order.orderNo }}</view>
        <text class="tag">{{ statusText(order.status) }}</text>
      </view>
      <view class="muted mt8">{{ order.pickup.name }} → {{ order.delivery.name }}</view>
      <view class="muted mt8" v-if="order.riderName">骑手：{{ order.riderName }}</view>
    </view>

    <view class="card">
      <view class="title mb12">投诉类型</view>
      <view class="chips">
        <view
          v-for="t in types"
          :key="t"
          class="chip"
          :class="{ 'chip-active': type === t }"
          @click="type = t"
        >{{ t }}</view>
      </view>
    </view>

    <view class="card">
      <view class="title mb12">问题描述</view>
      <textarea class="textarea" v-model="content" maxlength="300" placeholder="请描述遇到的问题，至少 5 个字" />
      <view class="muted mt12" style="text-align: right">{{ content.length }}/300</view>

      <view class="title mb12 mt16">上传凭证（可选）</view>
      <view class="imgs">
        <view class="img-item" v-for="(img, i) in images" :key="i">
          <image :src="img" mode="aspectFill" class="img" />
          <view class="img-del" @click="removeImg(i)">×</view>
        </view>
        <view class="img-add" @click="chooseImage" v-if="images.length < 3">+</view>
      </view>
      <view class="muted small mt12">原型说明：图片会上传到云存储；失败时仅保留本地预览，不影响工单提交</view>
    </view>

    <button class="btn btn-primary btn-block" :loading="submitting" @click="submit">提交投诉工单</button>
  </view>
</template>

<script>
import { orderApi } from '@/common/api.js'
import { statusText } from '@/common/util.js'

export default {
  data() {
    return {
      id: '',
      order: null,
      types: ['服务态度', '配送超时', '物品损坏', '送错地址', '其他'],
      type: '服务态度',
      content: '',
      images: [],
      submitting: false
    }
  },
  onLoad(options) {
    this.id = options.id
    this.load()
  },
  methods: {
    statusText,
    async load() {
      try {
        const res = await orderApi('detail', { orderId: this.id }, { silent: true })
        this.order = res.order
      } catch (e) {}
    },
    chooseImage() {
      uni.chooseImage({
        count: 3 - this.images.length,
        sizeType: ['compressed'],
        success: async (res) => {
          for (const path of res.tempFilePaths) {
            // 尝试上传到 uniCloud 云存储；失败则退回本地路径（原型不影响流程）
            try {
              const up = await uniCloud.uploadFile({ filePath: path })
              this.images.push(up.fileID)
            } catch (e) {
              this.images.push(path)
            }
          }
        }
      })
    },
    removeImg(i) {
      this.images.splice(i, 1)
    },
    async submit() {
      if (this.content.trim().length < 5) {
        return uni.showToast({ title: '请至少填写 5 个字的问题描述', icon: 'none' })
      }
      this.submitting = true
      try {
        await orderApi('createComplaint', {
          orderId: this.id,
          type: this.type,
          content: this.content,
          images: this.images
        }, { loading: true })
        uni.showToast({ title: '已提交，平台会尽快处理', icon: 'none' })
        setTimeout(() => uni.navigateBack(), 800)
      } catch (e) {} finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.chips { display: flex; flex-wrap: wrap; gap: 16rpx; }
.imgs { display: flex; flex-wrap: wrap; gap: 16rpx; }
.img-item { position: relative; width: 160rpx; height: 160rpx; }
.img { width: 160rpx; height: 160rpx; border-radius: 12rpx; background: #f0f2f5; }
.img-del {
  position: absolute; top: -10rpx; right: -10rpx; width: 40rpx; height: 40rpx;
  border-radius: 50%; background: rgba(0, 0, 0, 0.6); color: #fff;
  text-align: center; line-height: 40rpx; font-size: 26rpx;
}
.img-add {
  width: 160rpx; height: 160rpx; border-radius: 12rpx;
  border: 2rpx dashed #d9dfea; color: #a8b0bf; font-size: 52rpx;
  display: flex; align-items: center; justify-content: center;
}
</style>
