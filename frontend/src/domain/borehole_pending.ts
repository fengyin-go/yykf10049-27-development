import type { EntryRow } from '@/data/types'

export const MODULE = 'borehole_pending'
export const ENTITY = '钻孔待核项'
export const NAME = '钻孔待核清单'

export const FIELDS = [
  '补认单编号',
  '水样编号',
  '旧孔号',
  '采集深度',
  '确认钻孔编号',
  '采纳证据',
  '待核说明',
  '更新时间',
]
export const REQUIRED_FIELDS = ['补认单编号', '水样编号', '旧孔号']
export const STATUS_ORDER = ['待核', '已核结']
export const PENDING_STATUSES = ['待核']
export const DONE_STATUSES = ['已核结']
// 待核清单由补认单同步驱动，只保留核对与撤回两个本模块动作。
export const ACTION_RULES: Record<string, string> = {
  核对已办结: '已核结',
  撤回记录: '待核',
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
