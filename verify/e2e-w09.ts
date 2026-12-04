// W09 / K19 水样来源补认全流程端到端核验（针对真实本地数据层）。
// 用法：esbuild 打包后用 node 运行，见同目录 run.sh。
import { runAction, createEntry, resetModule } from '@/api/local-service'
import { listRows, saveRows, storageKey } from '@/data/local-store'

type Check = { name: string; pass: boolean; detail: string }
const results: Check[] = []

function check(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  -> ${detail}`}`)
}

function rowOf(moduleKey: string, id: number) {
  return listRows(moduleKey).find((r) => Number(r.id) === id)!
}

function findPending(moduleKey: string, codeField: string, code: string) {
  return listRows(moduleKey).find((r) => String(r[codeField]) === code)!
}

function act(moduleKey: string, id: number, action: string) {
  return runAction(moduleKey, id, action)
}

// 每个模块从种子数据重新开始，保证可重复运行。
for (const key of ['water_sample', 'source_reconfirm', 'borehole_pending', 'retest_apply', 'borehole']) {
  resetModule(key)
}

// ---------- 0. 初始状态 ----------
const w09 = findPending('water_sample', '水样编号', 'W09')
const src1 = findPending('source_reconfirm', '补认单编号', 'SRC-2026-0001')
const bp1 = findPending('borehole_pending', '补认单编号', 'SRC-2026-0001')
const rt1 = findPending('retest_apply', '复验申请号', 'RT-2026-0001')
check('初始：W09 仍为待确认水样', w09.status === '待确认', `实际 ${w09.status}`)
check('初始：W09 保留采集深度 18.5m', String(w09['采样深度']) === '18.5m', String(w09['采样深度']))
check('初始：补认单 SRC-2026-0001 为待补认', src1.status === '待补认', String(src1.status))
check('初始：K19 有两个候选孔 ZK-101/ZK-102', String(src1['候选钻孔编号']).includes('ZK-101') && String(src1['候选钻孔编号']).includes('ZK-102'), String(src1['候选钻孔编号']))
check('初始：钻孔待核清单已同步出 W09 待核项且深度/旧号可查', bp1.status === '待核' && String(bp1['旧孔号']) === 'K19' && String(bp1['采集深度']) === '18.5m', JSON.stringify(bp1))

// ---------- 1. 歧义未消除前，水样确认被挂起；补认单不能无证据确认 ----------
const holdResult = act('water_sample', Number(w09.id), '水样确认')
check('规则：来源有歧义时水样确认被拦截', !holdResult.ok && holdResult.message.includes('来源补认单'), holdResult.message)
const noEvidence = act('source_reconfirm', Number(src1.id), '确认来源')
check('规则：不填证据与选定孔不能确认来源', noEvidence.ok === false, noEvidence.message)

// 即便补了证据，候选不唯一且未人工选定时，系统也不得自动把 W09 归给任一孔。
const evidenceOnly = listRows('source_reconfirm').map((r) =>
  Number(r.id) === Number(src1.id)
    ? { ...r, '采纳证据': '纸质定位签（待选定）', '确认钻孔编号': '' }
    : r,
)
saveRows('source_reconfirm', evidenceOnly)
const autoAssign = runAction('source_reconfirm', Number(src1.id), '确认来源')
check('规则：系统不会自动把 W09 归给任一候选孔，须人工选定', autoAssign.ok === false && autoAssign.message.includes('不能自动归给'), autoAssign.message)
// 还原为无证据状态，后续步骤再统一补录纸签与选定孔。
saveRows('source_reconfirm', listRows('source_reconfirm').map((r) =>
  Number(r.id) === Number(src1.id)
    ? { ...r, '采纳证据': '', '确认钻孔编号': '' }
    : r,
))

// ---------- 2. 复验申请证据不足：不能临时收样，暂缓须写明原因 ----------
const tempBlocked = act('retest_apply', Number(rt1.id), '临时接收')
check('规则：补认未办结时复验员不能临时收样，样品仍由采样人持有', !tempBlocked.ok && tempBlocked.message.includes('采样人持有'), tempBlocked.message)
const holdWithoutReason = act('retest_apply', Number(rt1.id), '暂缓接收')
check('规则：暂缓接收不写原因会被拒绝', !holdWithoutReason.ok, holdWithoutReason.message)

// ---------- 3. 纸质定位签作为唯一证据，人工选定 ZK-101 后确认 ----------
const updatedSrc = listRows('source_reconfirm').map((r) =>
  Number(r.id) === Number(src1.id)
    ? {
        ...r,
        '采纳证据': '值班人纸质定位签（编号PS-0901，标注K19→ZK-101）',
        '确认钻孔编号': 'ZK-101',
        '确认人': '值班人乙',
      }
    : r,
)
// 直接通过 store 落盘模拟补录纸质签与人工选定
saveRows('source_reconfirm', updatedSrc)

// 另一人同时补入更正的旧孔沿革（并发材料）：只允许原样继续按实际证据办理，不改写已登记证据
const concurrentNote = createEntry('source_reconfirm', {
  '补认单编号': 'SRC-2026-0001-NOTE',
  '水样编号': 'W09',
  '旧孔号': 'K19',
  '采集深度': '18.5m',
  '候选钻孔编号': 'ZK-101、ZK-102',
  '查找失败原因': '',
  '采纳证据': '更正的旧孔沿革页（与定位签并行复核）',
  '确认钻孔编号': '',
  '确认人': '',
  '附注': '并发补录材料，不替代原单证据',
})
check('并发：另一人的孔沿革更正可作为新补认单材料并存', concurrentNote.ok, concurrentNote.message)

const confirmResult = act('source_reconfirm', Number(src1.id), '确认来源')
check('流程：凭纸签人工选定 ZK-101 后确认来源成功', confirmResult.ok, confirmResult.message)
const confirmed = rowOf('source_reconfirm', Number(src1.id))
check('结果：补认单已确认', confirmed.status === '已确认', String(confirmed.status))
check('留痕：原旧号 K19 保留', String(confirmed['旧孔号']) === 'K19', String(confirmed['旧孔号']))
check('留痕：实际确认孔身份为 ZK-101', String(confirmed['确认钻孔编号']) === 'ZK-101', String(confirmed['确认钻孔编号']))
check('留痕：采纳证据（纸签编号）可查', String(confirmed['采纳证据']).includes('PS-0901'), String(confirmed['采纳证据']))
check('留痕：采集深度 18.5m 仍在', String(confirmed['采集深度']) === '18.5m', String(confirmed['采集深度']))

// ---------- 4. 确认结果同步钻孔待核清单 ----------
const bpAfter = findPending('borehole_pending', '补认单编号', 'SRC-2026-0001')
check('同步：待核项变为已核结', bpAfter.status === '已核结', String(bpAfter.status))
check('同步：清单可查到实际确认孔 ZK-101', String(bpAfter['确认钻孔编号']) === 'ZK-101', String(bpAfter['确认钻孔编号']))
check('同步：清单保留当时采纳的证据', String(bpAfter['采纳证据']).includes('PS-0901'), String(bpAfter['采纳证据']))
check('同步：清单保留旧号 K19 与深度', String(bpAfter['旧孔号']) === 'K19' && String(bpAfter['采集深度']) === '18.5m', JSON.stringify(bpAfter))

// ---------- 5. 已办结补认单封存，不能改写 ----------
const sealed = act('source_reconfirm', Number(src1.id), '暂缓办理')
check('规则：已确认补认单封存，不能再改写状态', !sealed.ok && sealed.message.includes('封存'), sealed.message)

// ---------- 6. 来源确认后，原样品（W09）可以重试水样确认 ----------
const retryConfirm = act('water_sample', Number(w09.id), '水样确认')
check('流程：补证后 W09 水样确认放行', retryConfirm.ok, retryConfirm.message)
check('结果：W09 已确认', rowOf('water_sample', Number(w09.id)).status === '已确认', String(rowOf('water_sample', Number(w09.id)).status))

// ---------- 7. 同一份 W09 复验申请进入接收 ----------
const tempNow = act('retest_apply', Number(rt1.id), '临时接收')
check('流程：来源确认后复验员可临时收样', tempNow.ok, tempNow.message)
const finish = act('retest_apply', Number(rt1.id), '复验完成')
check('流程：临时接收后可复验办结', finish.ok, finish.message)

// ---------- 8. 查无历史孔号（W10 / K27）分支 ----------
const src2 = findPending('source_reconfirm', '补认单编号', 'SRC-2026-0002')
check('初始：W10 补认单为查无历史孔号', src2.status === '查无历史孔号', String(src2.status))
const retryWithoutEvidence = act('source_reconfirm', Number(src2.id), '补证后重试')
check('规则：无补证不能重试', !retryWithoutEvidence.ok && retryWithoutEvidence.message.includes('佐证材料'), retryWithoutEvidence.message)
const rt2 = findPending('retest_apply', '复验申请号', 'RT-2026-0002')
check('初始：W10 复验申请已暂缓且写明原因', rt2.status === '暂缓接收' && String(rt2['处置说明']).includes('证据不足'), String(rt2['处置说明']))
check('留痕：暂缓期间旧号 K27 与深度 9.0m 留在待补表', (() => {
  const bp = findPending('borehole_pending', '补认单编号', 'SRC-2026-0002')
  return String(bp['旧孔号']) === 'K27' && String(bp['采集深度']) === '9.0m' && bp.status === '待核'
})(), '待补表缺旧号或深度')

// 补入唯一证据后重试并确认
const src2Rows = listRows('source_reconfirm').map((r) =>
  Number(r.id) === Number(src2.id)
    ? { ...r, '采纳证据': '新补录的孔位台账页（K27→ZK-103）', '确认钻孔编号': 'ZK-103', '候选钻孔编号': 'ZK-103' }
    : r,
)
saveRows('source_reconfirm', src2Rows)
const retryOk = act('source_reconfirm', Number(src2.id), '补证后重试')
check('流程：取得补证后可重试原样品确认', retryOk.ok && rowOf('source_reconfirm', Number(src2.id)).status === '待补认', retryOk.message)
const confirm2 = act('source_reconfirm', Number(src2.id), '确认来源')
check('流程：唯一证据来源可确认', confirm2.ok, confirm2.message)

// 复验申请补依据后重提
const rt2Rows = listRows('retest_apply').map((r) =>
  Number(r.id) === Number(rt2.id) ? { ...r, '证据材料': '补认单确认结论与台账页' } : r,
)
saveRows('retest_apply', rt2Rows)
const resubmit = act('retest_apply', Number(rt2.id), '补充依据并重提')
check('流程：暂缓申请补依据后可重新提交接收', resubmit.ok && rowOf('retest_apply', Number(rt2.id)).status === '待接收', resubmit.message)
const temp2 = act('retest_apply', Number(rt2.id), '临时接收')
check('流程：重提后复验员可临时收样', temp2.ok, temp2.message)

// ---------- 9. 查找失败必须说明原因 ----------
const noReason = createEntry('source_reconfirm', {
  '补认单编号': 'SRC-NO-REASON',
  '水样编号': 'W99',
  '旧孔号': 'K99',
  '采集深度': '',
  '候选钻孔编号': '',
  '查找失败原因': '',
  '采纳证据': '',
  '确认钻孔编号': '',
  '确认人': '',
  '附注': '',
})
check('登记：补认单必填字段（采集深度）缺失时被拒绝', noReason.ok === false && noReason.message.includes('缺少必填字段'), noReason.message)
const created = createEntry('source_reconfirm', {
  '补认单编号': 'SRC-NEW',
  '水样编号': 'W99',
  '旧孔号': 'K99',
  '采集深度': '5.0m',
  '候选钻孔编号': '',
  '查找失败原因': '',
  '采纳证据': '',
  '确认钻孔编号': '',
  '确认人': '',
  '附注': '',
})
check('登记：必填齐全可开立补认单', created.ok, created.message)
const newRow = listRows('source_reconfirm').find((r) => String(r['补认单编号']) === 'SRC-NEW')!
const failNoReason = act('source_reconfirm', Number(newRow.id), '登记查找失败')
check('规则：登记查找失败不写原因被拒绝', !failNoReason.ok && failNoReason.message.includes('查找失败必须说明原因'), failNoReason.message)

// ---------- 10. 持久化：localStorage 中数据可回读 ----------
const persisted = JSON.parse(globalThis.localStorage.getItem(storageKey()) ?? '{}')
check('持久化：补认单数据已写入 localStorage', Array.isArray(persisted['source_reconfirm']) && persisted['source_reconfirm'].length >= 3, `条数 ${persisted['source_reconfirm']?.length}`)
check('持久化：钻孔待核清单随确认结果更新', persisted['borehole_pending'].some((r: Record<string, unknown>) => r['补认单编号'] === 'SRC-2026-0001' && r['status'] === '已核结'), '未找到已核结项')

// ---------- 汇总 ----------
const passed = results.filter((r) => r.pass).length
console.log(`\n${passed}/${results.length} 项核验通过`)
if (passed !== results.length) {
  console.log('失败项：')
  results.filter((r) => !r.pass).forEach((r) => console.log(` - ${r.name}: ${r.detail}`))
  process.exit(1)
}
