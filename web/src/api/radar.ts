import { request } from './client'

// F6 internal fallback candidate / needs_human_review, not a published contract.
export interface RadarParticipation { enrolled: boolean }
/** 匿名聚合：ok 返回人数；人数过少时只返回 insufficient，不暴露精确数字。 */
export type SameTypeStatus = 'ok' | 'insufficient' | 'not_enrolled'
export interface SameTypeCount {
  count: number | null
  status: SameTypeStatus
}

function objectWithKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}
export function parseRadarParticipation(value: unknown): RadarParticipation {
  if (!objectWithKeys(value, ['enrolled']) || typeof value.enrolled !== 'boolean') {
    throw new Error('参与状态响应格式不符合当前约定，请重新读取。')
  }
  return { enrolled: value.enrolled }
}
export function parseSameTypeCount(value: unknown): SameTypeCount {
  if (!objectWithKeys(value, ['count', 'status'])
    || !['ok', 'insufficient', 'not_enrolled'].includes(value.status as string)) {
    throw new Error('统计响应格式不符合当前约定，请重新读取。')
  }
  const status = value.status as SameTypeStatus
  if (status === 'ok' ? !Number.isInteger(value.count) || (value.count as number) < 0 : value.count !== null) {
    throw new Error('统计响应格式不符合当前约定，请重新读取。')
  }
  return { count: value.count as number | null, status }
}
export async function getRadarParticipation() {
  return parseRadarParticipation(await request<unknown>('/radar/participation'))
}
export async function updateRadarParticipation(body: RadarParticipation) {
  return parseRadarParticipation(await request<unknown>('/radar/participation', {
    method: 'PUT', data: { enrolled: body.enrolled },
  }))
}
export async function getSameTypeCount(params: { type_code?: string } = {}) {
  const query: string[] = []
  if (params.type_code !== undefined) query.push(`type_code=${encodeURIComponent(params.type_code)}`)
  return parseSameTypeCount(await request<unknown>(`/radar/same-type${query.length ? `?${query.join('&')}` : ''}`))
}
