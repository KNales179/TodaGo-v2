// Codes on screen only in a database the demo seeded (spec §16): DEMO_MODE pointed at a real database must not
// hand out anyone's email or reset codes.
import type { AppDeps } from '../../deps.ts'
import { DemoMeta } from './demo-meta.model.ts'

export async function showDemoCodes(deps: Pick<AppDeps, 'config'>): Promise<boolean> {
  return deps.config.demoMode && !!(await DemoMeta.exists({ key: 'demo' }))
}
