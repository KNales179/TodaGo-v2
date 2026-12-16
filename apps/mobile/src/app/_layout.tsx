// The root: fonts, settings and session, the intro while the server wakes (with the phone demo to try meanwhile),
// the bundled town pack or the first-open download, then the app with its providers (spec §14, §16).
import '../global.css'
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter'
import { Montserrat_700Bold, Montserrat_800ExtraBold } from '@expo-google-fonts/montserrat'
import { cssVars } from '@todago/config'
import { QueryClientProvider } from '@tanstack/react-query'
import { useFonts } from 'expo-font'
import { getLocales } from 'expo-localization'
import { router, Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { vars } from 'nativewind'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Banner, Txt } from '../components/ui/index.ts'
import { onSignedOut } from '../features/demo/demo.actions.ts'
import { DemoBanner } from '../features/demo/DemoBanner.tsx'
import { TryDemo } from '../features/demo/TryDemo.tsx'
import { Intro } from '../features/intro/Intro.tsx'
import { TourOverlay } from '../features/tour/TourOverlay.tsx'
import { wakeStep } from '../features/intro/wake.logic.ts'
import { PackDownload } from '../features/pack/PackDownload.tsx'
import { watchSignOut } from '../lib/api/session.ts'
import { queryClient, serverApi, session } from '../lib/app.ts'
import { useDemo } from '../lib/demo/mode.ts'
import { langFromLocale, setLang } from '../lib/i18n/index.ts'
import { LiveProvider } from '../lib/live/LiveProvider.tsx'
import { setOnline, useOnline } from '../lib/online.ts'
import { installBundledPack } from '../lib/pack/bundled.ts'
import { openTown, refreshTownQuietly } from '../lib/pack/town-store.ts'
import { loadPrefs } from '../lib/prefs.ts'
import { useMode, useT } from '../lib/theme.ts'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

const HEALTH_RETRY_MS = 3000
const OFFLINE_POLL_MS = 15_000

export default function RootLayout() {
  const mode = useMode()
  const t = useT()
  const online = useOnline()
  const demo = useDemo()
  const [fonts] = useFonts({ Montserrat_800ExtraBold, Montserrat_700Bold, Inter_400Regular, Inter_500Medium, Inter_600SemiBold })
  const startedAt = useRef(Date.now()).current
  const [answeredAt, setAnsweredAt] = useState<number | null>(null)
  const [introDoneAt, setIntroDoneAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const [boot, setBoot] = useState<{ hasTown: boolean } | null>(null)

  // Settings, the saved session and the installed pack, all read while the intro plays.
  useEffect(() => {
    void (async () => {
      const prefs = await loadPrefs()
      setLang(prefs.lang ?? langFromLocale(getLocales()[0]?.languageTag ?? null))
      const town = installBundledPack()
        .catch(() => false)
        .then(() => openTown().catch(() => false))
      const [, hasTown] = await Promise.all([session.restore(), town])
      setBoot({ hasTown })
    })()
  }, [])

  // Wake the server (Render's free tier sleeps), then check for a newer town pack. Always the real server, even
  // while someone tries the demo meanwhile.
  useEffect(() => {
    let stop = false
    const ping = async () => {
      while (!stop) {
        try {
          await serverApi.health()
          setAnsweredAt(Date.now())
          setOnline(true)
          const sync = await serverApi.sync().catch(() => null)
          void refreshTownQuietly(sync?.townPack ?? null).catch(() => undefined)
          return
        } catch {
          await new Promise((r) => setTimeout(r, HEALTH_RETRY_MS))
        }
      }
    }
    void ping()
    return () => void (stop = true)
  }, [])

  const step = wakeStep({ startedAt, answeredAt, introDoneAt }, now)
  useEffect(() => {
    if (step === 'done' || step === 'offline') return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [step])
  useEffect(() => {
    if (step === 'offline') setOnline(false)
  }, [step])

  // While offline, keep checking so the banner goes away on its own.
  useEffect(() => {
    if (online) return
    const id = setInterval(() => {
      void serverApi.health().then(() => setOnline(true), () => undefined)
    }, OFFLINE_POLL_MS)
    return () => clearInterval(id)
  }, [online])

  // Signed out anywhere (refused refresh, sign-out button, leaving the demo): forget cached data and go to the
  // welcome screen. Leaving the demo brings back a real session saved before it, if there was one.
  useEffect(
    () =>
      watchSignOut(session, () => {
        queryClient.clear()
        if (router.canDismiss()) router.dismissAll()
        router.replace('/welcome')
        void onSignedOut().then((back) => {
          if (back) router.replace('/')
        })
      }),
    [],
  )

  useEffect(() => {
    if (fonts) void SplashScreen.hideAsync().catch(() => undefined)
  }, [fonts])
  if (!fonts) return null

  const theme = [{ flex: 1 }, vars(cssVars(mode))]
  const opening = !demo && (!boot || step === 'intro' || step === 'idle' || step === 'idle_waking')
  // While the server wakes, the phone demo runs on the bundled pack with no server at all (spec §16).
  const tryMeanwhile = boot?.hasTown ? (
    <View className="gap-3">
      <Txt weight="semibold" className="text-center">
        {t('demo.tryWhileWaiting')}
      </Txt>
      <TryDemo navigate={false} compact />
    </View>
  ) : undefined
  return (
    <SafeAreaProvider>
      <View style={theme}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        {opening ? (
          <Intro onDone={() => setIntroDoneAt((v) => v ?? Date.now())} idle={introDoneAt !== null} waking={step === 'idle_waking'} demo={tryMeanwhile} />
        ) : !boot?.hasTown ? (
          <PackDownload onDone={() => setBoot({ hasTown: true })} />
        ) : (
          <QueryClientProvider client={queryClient}>
            <LiveProvider>
              {!online && !demo ? <Banner tone="error" text={t('app.offline')} /> : null}
              <DemoBanner />
              <Stack screenOptions={{ headerShown: false }} />
              <TourOverlay />
            </LiveProvider>
          </QueryClientProvider>
        )}
      </View>
    </SafeAreaProvider>
  )
}
