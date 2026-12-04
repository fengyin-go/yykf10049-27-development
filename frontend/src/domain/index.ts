import * as location from './location'
import * as specimen from './specimen'
import * as bag from './bag'
import * as photo from './photo'
import * as route from './route'
import * as env_cond from './env_cond'
import * as stratum from './stratum'
import * as tool from './tool'
import * as contamination from './contamination'
import * as chain from './chain'
import * as label from './label'
import * as preserve from './preserve'
import * as checklist from './checklist'
import * as sync from './sync'
import * as duplicate from './duplicate'
import * as blind from './blind'
import * as borehole from './borehole'
import * as water_sample from './water_sample'
import * as gas from './gas'
import * as geo_desc from './geo_desc'
import * as source_reconfirm from './source_reconfirm'
import * as borehole_pending from './borehole_pending'
import * as retest_apply from './retest_apply'

const DOMAINS = {
  location,
  specimen,
  bag,
  photo,
  route,
  env_cond,
  stratum,
  tool,
  contamination,
  chain,
  label,
  preserve,
  checklist,
  sync,
  duplicate,
  blind,
  borehole,
  water_sample,
  gas,
  geo_desc,
  source_reconfirm,
  borehole_pending,
  retest_apply,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
