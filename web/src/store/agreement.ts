import { reactive } from 'vue'

/** 协议版本：修改协议文本时必须同步递增，登录页会重新要求确认。 */
export const AGREEMENT_VERSION = '2026-12-04'
export const AGREEMENT_VERSION_LABEL = '2026 年 12 月 4 日'

const STORAGE_KEY = 'mbti_agreement_v1'

export interface AgreementState {
  version: string
  accepted_at: string
  /** 用户单独确认过公开名片授权 */
  public_authorized_at: string
}

function emptyState(): AgreementState {
  return { version: '', accepted_at: '', public_authorized_at: '' }
}

function readState(): AgreementState {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (raw && typeof raw === 'object') {
      return {
        version: typeof raw.version === 'string' ? raw.version : '',
        accepted_at: typeof raw.accepted_at === 'string' ? raw.accepted_at : '',
        public_authorized_at: typeof raw.public_authorized_at === 'string' ? raw.public_authorized_at : '',
      }
    }
  } catch {
    /* ignore */
  }
  return emptyState()
}

export const agreement = reactive<AgreementState>(readState())

function persist() {
  uni.setStorageSync(STORAGE_KEY, agreement)
}

/** 当前版本的用户协议与隐私政策是否已由用户主动勾选同意。 */
export function hasAgreedAgreement(): boolean {
  return agreement.version === AGREEMENT_VERSION && !!agreement.accepted_at
}

/** 登录成功时记录一次明确的协议同意，包含版本与时间。 */
export function acceptAgreement() {
  agreement.version = AGREEMENT_VERSION
  agreement.accepted_at = new Date().toISOString()
  persist()
}

/** 取消勾选时清除协议同意记录，保留其他授权记录。 */
export function clearAgreement() {
  agreement.version = ''
  agreement.accepted_at = ''
  persist()
}

/** 开启公开名片前记录一次独立的公开授权确认。 */
export function acceptPublicAuthorization() {
  agreement.public_authorized_at = new Date().toISOString()
  persist()
}

export function hasPublicAuthorization(): boolean {
  return !!agreement.public_authorized_at
}
