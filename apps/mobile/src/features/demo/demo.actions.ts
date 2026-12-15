// Starting and leaving the phone demo (spec §16). The session switches to demo tokens, which are never saved;
// leaving signs the demo out and brings back any real session saved on the phone.
import { router } from 'expo-router'
import { queryClient, session } from '../../lib/app.ts'
import { enterDemo, isDemo, leaveDemo } from '../../lib/demo/mode.ts'
import { demoTokens, type DemoRole } from '../../lib/demo/world.ts'
import { getTown } from '../../lib/pack/town-store.ts'

/** False when there's no town pack to run the demo on. */
export async function startDemo(role: DemoRole, opts: { navigate: boolean }): Promise<boolean> {
  const town = getTown()
  if (!town) return false
  queryClient.clear()
  enterDemo(role, town)
  await session.signIn(demoTokens(role))
  if (opts.navigate) {
    if (router.canDismiss()) router.dismissAll()
    router.replace('/')
  }
  return true
}

/** Signing out while in the demo leaves it (see onSignedOut). */
export const stopDemo = () => session.signOut()

/**
 * Called when the session is signed out. Out of a demo: drop the demo, then restore whatever real session the
 * phone has saved (none was overwritten while in the demo). True when a real session came back.
 */
export async function onSignedOut(): Promise<boolean> {
  if (!isDemo()) return false
  leaveDemo()
  return !!(await session.restore())
}
