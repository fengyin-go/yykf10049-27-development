import type { ActionResult, EntryRow } from '@/data/types'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
export const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚', '暂缓']

export function isNegativeAction(action: string): boolean {
  return NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb))
}

/**
 * 统一的挂起判定：已确认/已办结类状态不再挂起，其余状态都算待处理。
 * 模块也可以通过 pendingStatuses 显式声明自己的待办状态集合。
 */
export function isPendingStatus(status: string, pendingStatuses?: string[]): boolean {
  if (pendingStatuses) {
    return pendingStatuses.includes(status)
  }
  return !['已确认', '已办结', '已核结'].includes(status)
}

/** 领域自定义动作返回失败回执。 */
export function fail(message: string): ActionResult {
  return { ok: false, message }
}

/** 领域自定义动作返回成功回执；跨模块落盘由领域通过 saveRows 自行完成。 */
export function ok(message: string): ActionResult {
  return { ok: true, message }
}

/** 在一组行里替换指定 id 的行，返回新数组；找不到时原样返回。 */
export function replaceRow(rows: EntryRow[], id: number, patch: Partial<EntryRow>): EntryRow[] {
  return rows.map((row): EntryRow => {
    if (Number(row.id) !== id) {
      return row
    }
    const merged: EntryRow = { ...row }
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) {
        merged[key] = value
      }
    }
    return merged
  })
}
