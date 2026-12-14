// Push notifications (spec §14): register the Expo token when the phone allows it; skipped without a projectId (Expo Go).
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { api } from './app.ts'

let registered: string | null = null

export async function registerPush(): Promise<void> {
  try {
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
    if (!projectId || !Device.isDevice) return
    const perm = await Notifications.requestPermissionsAsync()
    if (!perm.granted) return
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId })
    if (data === registered) return
    await api.addPushToken(data)
    registered = data
  } catch {
    // Push is a convenience: the socket and the screens still show everything.
  }
}

/** Before signing out, so this phone stops getting that account's notifications. */
export async function unregisterPush(): Promise<void> {
  if (!registered) return
  await api.removePushToken(registered).catch(() => undefined)
  registered = null
}

export async function signOutEverywhere(): Promise<void> {
  await unregisterPush()
  await api.logout()
}
