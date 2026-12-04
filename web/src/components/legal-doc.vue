<template>
  <view class="legal">
    <view class="legal-head">
      <view class="eyebrow">LEGAL / 正式文本</view>
      <view class="h1">{{ title }}</view>
      <view class="p">{{ lead }}</view>
      <view class="small">生效日期：{{ effective }}</view>
    </view>

    <view v-for="(section, index) in sections" :key="section.heading" class="legal-section">
      <view class="h3">{{ index + 1 }}. {{ section.heading }}</view>
      <view v-for="(paragraph, i) in section.paragraphs" :key="i" class="p">{{ paragraph }}</view>
    </view>

    <view class="legal-foot small">
      如你对本{{ docType }}有任何疑问，可通过应用内「我的」页面公示的联系方式与我们联系。
      若你不同意本{{ docType }}的任何内容，请停止使用本服务并退出登录。
    </view>
  </view>
</template>
<script setup lang="ts">
defineProps<{
  title: string
  lead: string
  effective: string
  docType: string
  sections: { heading: string; paragraphs: string[] }[]
}>()
</script>
<style scoped>
.legal {
  padding-bottom: 24px;
}
.legal-head .h1 {
  margin-bottom: 10px;
}
.legal-section {
  margin-top: 22px;
}
.legal-section .h3 {
  margin-bottom: 6px;
  font-size: 14px;
  font-weight: 700;
  color: #332b45;
}
.legal-section .p {
  margin-bottom: 8px;
}
.legal-foot {
  margin-top: 26px;
  padding-top: 16px;
  border-top: 1px solid #ece6f5;
  line-height: 1.8;
}
</style>
