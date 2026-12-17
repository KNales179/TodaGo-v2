// The app-update checks wired to Expo: expo.dev for code updates, the repo's release note for a new APK.
import * as Application from 'expo-application'
import * as Updates from 'expo-updates'
import { Linking, Platform } from 'react-native'
import { releaseUrl } from '../env.ts'
import { apkUpdate, codeUpdate, type Release } from './app-update.logic.ts'

/** True once a newer code update has downloaded; it starts on restart (or on the next open by itself). */
export const checkCodeUpdate = () => codeUpdate(Updates)

/** A newer APK than the one installed, on Android only. */
export const checkApkUpdate = (): Promise<Release | null> =>
  Platform.OS === 'android' ? apkUpdate(Application.nativeApplicationVersion, releaseUrl()) : Promise.resolve(null)

export const restartIntoUpdate = () => Updates.reloadAsync()
export const openApk = (release: Release) => Linking.openURL(release.apk)
