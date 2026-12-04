/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleHold = {
  action: string
  source: string
  match_field: string
  source_status?: string
  block_statuses?: string[]
  message: string
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: ModuleHold | null
  pendingStatuses?: string[]
  doneStatuses?: string[]
  metrics: string[]
}

export type CustomActionResult = ActionResult

export type CustomActionContext = {
  action: string
  row: EntryRow
  rows: EntryRow[]
  listRows: (key: string) => EntryRow[]
  saveRows: (key: string, rows: EntryRow[]) => void
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}
