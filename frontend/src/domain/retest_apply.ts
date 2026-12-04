import type { CustomActionContext, CustomActionResult, EntryRow } from '@/data/types'
import { fail, isNegativeAction, isPendingStatus, ok, replaceRow } from './action-utils'
import { openFormForWater } from './source_reconfirm'

export const MODULE = 'retest_apply'
export const ENTITY = '复验申请'
export const NAME = '复验申请'

export const FIELDS = [
  '复验申请号',
  '水样编号',
  '采样深度',
  '旧孔号',
  '证据材料',
  '处置说明',
  '复验员',
  '附注',
]
export const REQUIRED_FIELDS = ['复验申请号', '水样编号', '采样深度', '旧孔号']
export const STATUS_ORDER = ['草稿', '待接收', '临时接收', '暂缓接收', '复验中', '已办结']
export const PENDING_STATUSES = ['草稿', '待接收', '暂缓接收', '复验中']
export const DONE_STATUSES = ['临时接收', '已办结']
export const ACTION_RULES: Record<string, string> = {
  提交申请: '待接收',
  临时接收: '临时接收',
  暂缓接收: '暂缓接收',
  补充依据并重提: '待接收',
  复验完成: '已办结',
  撤回记录: '草稿',
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/** 该水样是否已有办结（确认来源）的补认单可作为定位依据。 */
function hasConfirmedSource(listRows: (key: string) => EntryRow[], waterCode: string): boolean {
  return listRows('source_reconfirm').some(
    (row) => String(row['水样编号']) === waterCode && row.status === '已确认',
  )
}

export function customAction(ctx: CustomActionContext): CustomActionResult {
  const { action, row, rows, listRows, saveRows } = ctx
  const target = ACTION_RULES[action]
  if (!target) {
    return fail(`${ENTITY}没有登记「${action}」这个动作`)
  }
  const waterCode = String(row['水样编号'] ?? '')

  if (action === '临时接收') {
    if (row.status !== '待接收') {
      return fail('只有待接收的复验申请可以办理临时接收')
    }
    const openForm = openFormForWater(listRows('source_reconfirm'), waterCode)
    if (openForm) {
      return fail(
        `水样${waterCode}的来源补认单（${openForm['补认单编号']}）仍为「${openForm.status}」，定位依据不足，复验员不能临时收样；样品仍由采样人持有，须先补定位依据`,
      )
    }
    if (!hasConfirmedSource(listRows, waterCode)) {
      return fail(
        `水样${waterCode}尚无已确认来源的补认单，定位依据不足，复验员不能临时收样；样品仍由采样人持有并补定位依据`,
      )
    }
  }

  if (action === '暂缓接收') {
    if (row.status !== '待接收') {
      return fail('只有待接收的复验申请可以暂缓接收')
    }
    if (!String(row['处置说明'] ?? '').trim()) {
      return fail('证据不足决定暂缓时，必须在「处置说明」中写明暂缓原因，原旧孔号与深度留在待补表，可补证后重试')
    }
  }

  if (action === '补充依据并重提') {
    if (row.status !== '暂缓接收') {
      return fail('只有暂缓接收的申请，在补入定位依据后才能重新提交接收')
    }
    if (!String(row['证据材料'] ?? '').trim()) {
      return fail('重新提交前须先补入定位依据（写入「证据材料」）')
    }
  }

  if (action === '复验完成') {
    if (row.status !== '临时接收' && row.status !== '复验中') {
      return fail('只有已临时接收或复验中的申请可以办结')
    }
  }

  const updated: EntryRow = {
    ...row,
    status: target,
    pending: isPendingStatus(target, PENDING_STATUSES),
    abnormal: isNegativeAction(action),
  }
  const nextRows = replaceRow(rows, Number(row.id), updated)
  saveRows(MODULE, nextRows)
  return ok(`复验申请已${action}，当前状态「${target}」`)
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
