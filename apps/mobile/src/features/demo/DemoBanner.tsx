// Shown on every screen while the phone demo is on (spec §16), with the way out.
import { Banner } from '../../components/ui/index.ts'
import { useDemo } from '../../lib/demo/mode.ts'
import { useT } from '../../lib/theme.ts'
import { stopDemo } from './demo.actions.ts'

export function DemoBanner() {
  const t = useT()
  const demo = useDemo()
  if (!demo) return null
  return <Banner text={t('demo.banner')} action={t('demo.leave')} onAction={() => void stopDemo()} />
}
