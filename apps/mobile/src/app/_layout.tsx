// The root: fonts, settings and session, the intro while the server wakes, the first-open pack download,
// then the app with its providers (spec §14).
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
import { Banner } from '../components/ui/index.ts'
import { Intro } from '../features/intro/Intro.tsx'
import { wakeStep } from '../features/intro/wake.logic.ts'
import { PackDownload } from '../features/pack/PackDownload.tsx'
import { api, queryClient, session } from '../lib/app.ts'
import { langFromLocale, setLang } from '../lib/i18n/index.ts'
import { LiveProvider } from '../lib/live/LiveProvider.tsx'
import { setOnline, useOnline } from '../lib/online.ts'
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
      const [, hasTown] = await Promise.all([session.restore(), openTown().catch(() => false)])
      setBoot({ hasTown })
    })()
  }, [])

  // Wake the server (Render's free tier sleeps), then check for a newer town pack.
  useEffect(() => {
    let stop = false
    const ping = async () => {
      while (!stop) {
        try {
          await api.health()
          setAnsweredAt(Date.now())
          setOnline(true)
          const sync = await api.sync().catch(() => null)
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
      void api.health().then(() => setOnline(true), () => undefined)
    }, OFFLINE_POLL_MS)
    return () => clearInterval(id)
  }, [online])

  // Signed out anywhere (refused refresh, sign-out button): forget cached data and go to the welcome screen.
  useEffect(
    () =>
      session.subscribe(() => {
        if (!session.current()) {
          queryClient.clear()
          if (router.canDismiss()) router.dismissAll()
          router.replace('/welcome')
        }
      }),
    [],
  )

  useEffect(() => {
    if (fonts) void SplashScreen.hideAsync().catch(() => undefined)
  }, [fonts])
  if (!fonts) return null

  const theme = [{ flex: 1 }, vars(cssVars(mode))]
  const opening = !boot || step === 'intro' || step === 'idle' || step === 'idle_waking'
  return (
    <SafeAreaProvider>
      <View style={theme}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        {opening ? (
          <Intro onDone={() => setIntroDoneAt((v) => v ?? Date.now())} idle={introDoneAt !== null} waking={step === 'idle_waking'} />
        ) : !boot.hasTown ? (
          <PackDownload onDone={() => setBoot({ hasTown: true })} />
        ) : (
          <QueryClientProvider client={queryClient}>
            <LiveProvider>
              {!online ? <Banner tone="error" text={t('app.offline')} /> : null}
              <Stack screenOptions={{ headerShown: false }} />
            </LiveProvider>
          </QueryClientProvider>
        )}
      </View>
    </SafeAreaProvider>
  )
}
