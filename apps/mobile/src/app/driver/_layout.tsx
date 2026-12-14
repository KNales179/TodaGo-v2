import { Tabs } from 'expo-router'
import { useColors, useT } from '../../lib/theme.ts'

export default function DriverTabs() {
  const t = useT()
  const c = useColors()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line, minHeight: 60 },
        tabBarLabelStyle: { fontFamily: 'Inter_500Medium', fontSize: 13 },
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarButtonTestID: 'tab-home' }} />
      <Tabs.Screen name="earnings" options={{ title: t('nav.earnings'), tabBarButtonTestID: 'tab-earnings' }} />
      <Tabs.Screen name="history" options={{ title: t('nav.history'), tabBarButtonTestID: 'tab-history' }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  )
}
