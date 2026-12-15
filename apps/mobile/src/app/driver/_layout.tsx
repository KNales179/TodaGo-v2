import { Tabs } from 'expo-router'
import { PlatformPressable } from 'expo-router/react-navigation'
import { TourTarget } from '../../features/tour/TourTarget.tsx'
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
      <Tabs.Screen
        name="earnings"
        options={{
          title: t('nav.earnings'),
          tabBarButtonTestID: 'tab-earnings',
          // The driver tour's last step points here (spec §16).
          tabBarButton: (props) => (
            <TourTarget id="earnings-tab" style={{ flex: 1 }}>
              <PlatformPressable {...props} />
            </TourTarget>
          ),
        }}
      />
      <Tabs.Screen name="history" options={{ title: t('nav.history'), tabBarButtonTestID: 'tab-history' }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  )
}
