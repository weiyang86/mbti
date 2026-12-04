<template>
  <view class="page">
    <proto-nav />
    <view class="page-intro">
      <text class="tag">Native 扫码支付</text>
      <view class="h2">真实微信支付验证</view>
      <view class="p">电脑展示二维码，手机微信扫码支付。用于验证：下单 → 支付 → 回调 → 解锁权益。</view>
    </view>

    <view v-if="error" class="notice warn">{{ error }}</view>

    <view v-if="!orderId" class="panel">
      <StateView v-if="loading" state="loading" title="正在读取可下单的结果…" />
      <view v-else-if="!results.length" class="notice warn">
        当前浏览器还没有测评结果。请先完成一次测评（或自选类型）并留下结果，再回到本页。
        <button class="btn secondary full mt" @click="createQuickResult">快速创建一个自选结果（INFP）</button>
        <button class="btn ghost full mt" @click="goTest">去做测评</button>
      </view>
      <view v-else>
        <view class="h3">选择结果</view>
        <view class="picker">
          <view
            v-for="item in results"
            :key="item.id"
            class="pick"
            :class="{ active: item.id === resultId }"
            @click="resultId = item.id"
          >
            <text class="b">{{ item.type_code }}</text>
            <text class="small">{{ formatTime(item.submitted_at) }}</text>
          </view>
        </view>
        <view class="h3 mt">选择商品</view>
        <view class="picker">
          <view
            v-for="product in products"
            :key="product.code"
            class="pick"
            :class="{ active: product.code === productCode, disabled: !product.saleable }"
            @click="chooseProduct(product.code)"
          >
            <text class="b">{{ product.name }}</text>
            <text class="small">{{ priceLabel(product) }}{{ product.saleable ? '' : ' · 暂不可下单' }}</text>
          </view>
        </view>
        <button class="btn full mt" :disabled="busy || !resultId || !productCode" @click="start">
          {{ busy ? '正在创建订单并下单…' : '创建订单并生成支付二维码' }}
        </button>
      </view>
    </view>

    <view v-if="orderId" class="panel" :class="`tone-${tone}`">
      <view class="order">
        <view class="order-symbol">{{ symbol }}</view>
        <view class="order-info">
          <text class="b">{{ statusLabel }}</text>
          <text class="small">订单号：{{ orderId }}</text>
          <text class="small">金额：¥{{ (amount / 100).toFixed(2) }}</text>
        </view>
      </view>

      <view v-if="codeUrl && status === 'pending'">
        <view class="h3">请用手机微信扫码支付</view>
        <image v-if="qrImage" class="qr" :src="qrImage" mode="widthFix" @error="qrFailed = true" />
        <view class="notice">
          {{ qrImage ? '扫码后确认支付，本页会自动刷新订单状态。' : '二维码图片未加载，可复制支付链接后用其他工具生成二维码。' }}
        </view>
        <button class="btn secondary full mt" @click="copyCodeUrl">复制支付链接</button>
      </view>

      <view class="notice" :class="status === 'paid' ? 'ok' : 'warn'">{{ statusHint }}</view>

      <view class="mini-list">
        <button class="btn secondary full" :disabled="loading" @click="refreshStatus">刷新支付状态</button>
        <button class="btn ghost full" @click="reset">再测一笔</button>
        <button class="btn ghost full" @click="goOrders">查看我的订单与权益</button>
      </view>
      <view class="fine">订单与权益以服务端记录为准；本页仅用于真实支付联调。</view>
    </view>

    <proto-footer />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import StateView from '@/components/state-view.vue'
import {
  createOrder,
  getOrderStatus,
  listProducts,
  requestNativePay,
  type OrderStatusValue,
  type PaymentProduct,
} from '@/api/payment'
import { createSelfSelectResult, listResults } from '@/api/results'
import { baseURL, requestErrorMessage } from '@/api/client'
import type { ResultSnapshotSummary } from '@/api/types'
import { formatMoney, isTerminalOrder, orderStatusHint, orderStatusLabel, orderTone } from '@/utils/payment-display'

const intentStorageKey = `mbti_purchase_intent_v1:${baseURL}`

const loading = ref(false)
const busy = ref(false)
const error = ref('')
const results = ref<ResultSnapshotSummary[]>([])
const products = ref<PaymentProduct[]>([])
const resultId = ref('')
const productCode = ref('')

const orderId = ref('')
const status = ref<OrderStatusValue>('pending')
const amount = ref(0)
const codeUrl = ref('')
const qrFailed = ref(false)

let timer: ReturnType<typeof setInterval> | undefined
let pollRemaining = 0

const statusLabel = computed(() => orderStatusLabel(status.value))
const statusHint = computed(() => orderStatusHint(status.value))
const tone = computed(() => orderTone(status.value))
const symbol = computed(() => {
  if (status.value === 'paid') return '✓'
  if (status.value === 'failed') return '!'
  if (status.value === 'refunded') return '↺'
  return '✦'
})
const qrImage = computed(() => !qrFailed.value && codeUrl.value
  ? `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(codeUrl.value)}`
  : '')

onShow(() => {
  if (!orderId.value && !results.value.length && !loading.value) void loadOptions()
})
onUnload(stopPolling)

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN') : value
}

async function loadOptions() {
  loading.value = true
  error.value = ''
  try {
    const [resultList, productList] = await Promise.all([listResults({ limit: 10 }), listProducts()])
    results.value = resultList.items
    products.value = productList.items
    resultId.value = results.value[0]?.id || ''
    const first = products.value.find((item) => item.saleable) || products.value[0]
    productCode.value = first?.code || ''
  } catch (e) {
    error.value = requestErrorMessage(e, '读取结果或商品失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function chooseProduct(code: string) {
  const product = products.value.find((item) => item.code === code)
  if (product?.saleable) productCode.value = code
}

function priceLabel(product: PaymentProduct) {
  return formatMoney(product.amount, product.currency).replace(/^CNY\s*/, '¥')
}

async function start() {
  if (busy.value || !resultId.value || !productCode.value) return
  busy.value = true
  error.value = ''
  qrFailed.value = false
  try {
    const order = await createOrder({ result_id: resultId.value, product_code: productCode.value })
    orderId.value = order.id
    amount.value = order.amount
    status.value = order.status
    if (order.status !== 'pending') return
    const payment = await requestNativePay(order.id)
    codeUrl.value = payment.code_url
    startPolling()
  } catch (e) {
    error.value = requestErrorMessage(e, '发起 Native 支付失败，请稍后重试')
  } finally {
    busy.value = false
  }
}

async function refreshStatus() {
  if (!orderId.value) return
  loading.value = true
  try {
    const order = await getOrderStatus(orderId.value)
    status.value = order.status
    if (isTerminalOrder(order.status)) stopPolling()
  } catch (e) {
    error.value = requestErrorMessage(e, '查询订单状态失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function startPolling() {
  stopPolling()
  pollRemaining = 120
  timer = setInterval(() => {
    if (pollRemaining-- <= 0) { stopPolling(); return }
    void refreshStatus()
  }, 2000)
}

function stopPolling() {
  if (timer) clearInterval(timer)
  timer = undefined
}

function reset() {
  stopPolling()
  // Drop the purchase intent so "再测一笔" creates a brand-new order for the same result.
  try { uni.removeStorageSync(intentStorageKey) } catch { /* ignore */ }
  orderId.value = ''
  codeUrl.value = ''
  qrFailed.value = false
  error.value = ''
  status.value = 'pending'
}

function copyCodeUrl() {
  if (!codeUrl.value) return
  uni.setClipboardData({ data: codeUrl.value })
}

function goTest() {
  uni.navigateTo({ url: '/pages/test-intro/test-intro' })
}

async function createQuickResult() {
  loading.value = true
  error.value = ''
  try {
    await createSelfSelectResult({ type_code: 'INFP', source: 'self_select' })
    await loadOptions()
  } catch (e) {
    error.value = requestErrorMessage(e, '创建自选结果失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function goOrders() {
  uni.navigateTo({ url: '/pages/orders/orders' })
}
</script>

<style scoped lang="scss">
.picker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}
.pick {
  flex: 1 1 180px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 1px solid #e9e2f1;
  border-radius: 14px;
  background: #fff;
  cursor: pointer;
}
.pick.active {
  border-color: var(--primary, #7560df);
  box-shadow: 0 0 0 2px rgba(117, 96, 223, 0.15);
}
.pick.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.qr {
  display: block;
  width: 260px;
  height: 260px;
  margin: 12px auto;
  background: #fff;
}
</style>
