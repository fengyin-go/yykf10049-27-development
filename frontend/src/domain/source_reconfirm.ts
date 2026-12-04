import type { CustomActionContext, CustomActionResult, EntryRow } from '@/data/types'
import { fail, isNegativeAction, isPendingStatus, ok, replaceRow } from './action-utils'

export const MODULE = 'source_reconfirm'
export const ENTITY = '水样来源补认单'
export const NAME = '水样来源补认'
export const BOREHOLE_PENDING_MODULE = 'borehole_pending'

export const FIELDS = [
  '补认单编号',
  '水样编号',
  '旧孔号',
  '采集深度',
  '候选钻孔编号',
  '查找失败原因',
  '采纳证据',
  '确认钻孔编号',
  '确认人',
  '附注',
]
export const REQUIRED_FIELDS = ['补认单编号', '水样编号', '旧孔号', '采集深度']
export const STATUS_ORDER = ['草稿', '待补认', '查无历史孔号', '已确认', '暂缓', '已撤回']
export const PENDING_STATUSES = ['草稿', '待补认', '查无历史孔号', '暂缓']
export const DONE_STATUSES = ['已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = {
  提交补认: '待补认',
  登记查找失败: '查无历史孔号',
  补证后重试: '待补认',
  确认来源: '已确认',
  暂缓办理: '暂缓',
  撤回记录: '已撤回',
}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/** 已办结的补认单（含确认/撤回）一律封存，只能另开新单办理更正。 */
function isSealed(row: EntryRow): boolean {
  return row.status === '已确认' || row.status === '已撤回'
}

/** 候选钻孔编号字段按顿号/逗号/分号/空白拆成去重后的候选列表。 */
export function splitCandidates(raw: string): string[] {
  return raw
    .split(/[、,，;；\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, all) => all.indexOf(item) === index)
}

/** 把补认单的状态结论同步到钻孔待核清单（按补认单编号 upsert，草稿不上清单）。 */
export function syncBoreholePending(
  forms: EntryRow[],
  current: EntryRow[] = [],
): EntryRow[] {
  const today = new Date().toISOString().slice(0, 10)
  const kept = current.filter((row) =>
    forms.some((form) => form['补认单编号'] === row['补认单编号']),
  )
  const next = [...kept]
  for (const form of forms) {
    if (form.status === '草稿') {
      continue
    }
    const confirmed = form.status === '已确认'
    const existingIndex = next.findIndex((row) => row['补认单编号'] === form['补认单编号'])
    const id = existingIndex >= 0 ? next[existingIndex].id : Math.max(0, ...next.map((row) => Number(row.id) || 0)) + 1
    const row: EntryRow = {
      id,
      status: confirmed ? '已核结' : '待核',
      pending: !confirmed,
      abnormal: !confirmed && form.status === '暂缓',
      补认单编号: String(form['补认单编号'] ?? ''),
      水样编号: String(form['水样编号'] ?? ''),
      旧孔号: String(form['旧孔号'] ?? ''),
      采集深度: String(form['采集深度'] ?? ''),
      确认钻孔编号: String(form['确认钻孔编号'] ?? ''),
      采纳证据: String(form['采纳证据'] ?? ''),
      待核说明: confirmed
        ? `已按${form['采纳证据'] || '采纳证据'}确认孔位`
        : `来源待补认：${form['查找失败原因'] || '历史孔号尚不能唯一定位'}`,
      更新时间: today,
    }
    if (existingIndex >= 0) {
      next[existingIndex] = row
    } else {
      next.push(row)
    }
  }
  return next
}

/** 找到某份水样当前仍在办理中的补认单（已确认/已撤回的不算）。 */
export function openFormForWater(forms: EntryRow[], waterCode: string): EntryRow | undefined {
  return forms.find(
    (row) => String(row['水样编号']) === waterCode && !isSealed(row) && row.status !== '草稿',
  )
}

export function customAction(ctx: CustomActionContext): CustomActionResult {
  const { action, row, rows, listRows, saveRows } = ctx
  if (isSealed(row)) {
    return fail(`补认单${row['补认单编号']}已办结，确认结论与采纳证据已封存；更正须另开新单，不能改写原记录`)
  }

  const target = ACTION_RULES[action]
  if (!target) {
    return fail(`${ENTITY}没有登记「${action}」这个动作`)
  }

  if (action === '登记查找失败') {
    if (!String(row['查找失败原因'] ?? '').trim()) {
      return fail('查找失败必须说明原因：请在「查找失败原因」中写明查无历史孔号或候选不唯一的具体情况')
    }
  }

  if (action === '补证后重试') {
    if (row.status !== '查无历史孔号' && row.status !== '暂缓') {
      return fail('只有查找失败或暂缓的补认单，在水样采集取得补证后才能重试原样品确认')
    }
    if (!String(row['采纳证据'] ?? '').trim()) {
      return fail('重试前须先补入佐证材料（写入「采纳证据」），没有补证不能重试原样品确认')
    }
  }

  if (action === '确认来源') {
    const candidates = splitCandidates(String(row['候选钻孔编号'] ?? ''))
    const evidence = String(row['采纳证据'] ?? '').trim()
    const chosen = String(row['确认钻孔编号'] ?? '').trim()
    if (!evidence) {
      return fail('确认来源必须登记实际采纳的证据（如纸质定位签、旧孔沿革更正页）')
    }
    if (!chosen) {
      // 系统绝不替人选孔：候选不唯一时必须人工凭唯一定位证据选定后再确认。
      return candidates.length > 1
        ? fail(
            `旧孔号${row['旧孔号']}对应${candidates.length}个候选孔（${candidates.join('、')}），来源存在歧义，不能自动归给任一孔；须凭唯一定位证据人工选定「确认钻孔编号」后再确认`,
          )
        : fail('确认来源必须填写实际确认的钻孔编号')
    }
    if (candidates.length > 0 && !candidates.includes(chosen)) {
      return fail(`选定的钻孔${chosen}不在候选清单（${candidates.join('、')}）内，不能确认`)
    }
    // 选定孔必须在钻孔记录中真实存在，避免把水样确认给查无实据的孔。
    const borehole = listRows('borehole')
    if (!borehole.some((item) => String(item['钻孔编号']) === chosen)) {
      return fail(`钻孔记录中查不到编号为 ${chosen} 的孔，不能确认来源`)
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
  const pendingRows = syncBoreholePending(nextRows, listRows(BOREHOLE_PENDING_MODULE))
  saveRows(BOREHOLE_PENDING_MODULE, pendingRows)
  return ok(`补认单已${action}，当前状态「${target}」`)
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
