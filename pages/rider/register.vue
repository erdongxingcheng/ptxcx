<template>
  <view class="page">
    <view class="card">
      <view class="title mb12">骑手入驻申请</view>
      <view class="muted">提交后由平台管理员审核（模拟审核，可在 Web 后台通过）</view>
    </view>

    <view class="card">
      <view class="field">
        <text class="field-label">姓名</text>
        <input class="input flex1" v-model="form.name" placeholder="请输入真实姓名" />
      </view>
      <view class="field">
        <text class="field-label">手机号</text>
        <input class="input flex1" v-model="form.phone" type="number" maxlength="11" placeholder="接单联系电话" />
      </view>
      <view class="field">
        <text class="field-label">身份证号</text>
        <input class="input flex1" v-model="form.idCard" maxlength="18" placeholder="18 位身份证号（仅格式校验）" />
      </view>
      <view class="field" style="align-items: flex-start">
        <text class="field-label" style="margin-top: 12rpx">本人照片</text>
        <view class="flex1">
          <view class="photo-box" @click="choosePhoto">
            <image v-if="form.photo" :src="form.photo" mode="aspectFill" class="photo" />
            <view v-else class="photo-placeholder">
              <view style="font-size: 44rpx">＋</view>
              <view class="muted small">上传照片</view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <view class="card muted small">
      <view>· 课程原型：身份证号仅做 18 位格式校验，不做实名核验</view>
      <view class="mt8">· 照片尝试上传云存储；上传失败时仅保存本地路径，不影响审核流程</view>
      <view class="mt8">· 审核通过后可在工作台开启「上线」接收订单</view>
    </view>

    <button class="btn btn-primary btn-block" :loading="submitting" @click="submit">提交申请</button>
  </view>
</template>

<script>
import { riderApi, getStoredUser } from '@/common/api.js'

export default {
  data() {
    return {
      form: { name: '', phone: '', idCard: '', photo: '' },
      submitting: false
    }
  },
  onLoad() {
    const u = getStoredUser()
    if (u) this.form.phone = u.phone
  },
  methods: {
    choosePhoto() {
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: async (res) => {
          const path = res.tempFilePaths[0]
          // 优先上传云存储，失败则用本地临时路径（原型可接受）
          try {
            const up = await uniCloud.uploadFile({ filePath: path })
            this.form.photo = up.fileID
          } catch (e) {
            this.form.photo = path
          }
        }
      })
    },
    async submit() {
      if (!this.form.name.trim()) return uni.showToast({ title: '请填写姓名', icon: 'none' })
      if (!/^\d{17}[\dXx]$/.test(this.form.idCard)) return uni.showToast({ title: '身份证号格式不正确', icon: 'none' })
      if (!this.form.photo) return uni.showToast({ title: '请上传本人照片', icon: 'none' })

      this.submitting = true
      try {
        await riderApi('register', this.form, { loading: true })
        uni.showToast({ title: '已提交，等待审核', icon: 'none' })
        setTimeout(() => uni.redirectTo({ url: '/pages/rider/home' }), 900)
      } catch (e) {} finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style scoped>
.photo-box { width: 200rpx; height: 200rpx; }
.photo { width: 200rpx; height: 200rpx; border-radius: 12rpx; }
.photo-placeholder {
  width: 200rpx; height: 200rpx; border-radius: 12rpx;
  border: 2rpx dashed #d9dfea; display: flex; flex-direction: column;
  align-items: center; justify-content: center; color: #a8b0bf;
}
</style>
