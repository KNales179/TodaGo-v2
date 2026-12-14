import '../global.css'
import { Inter_400Regular } from '@expo-google-fonts/inter'
import { Montserrat_800ExtraBold } from '@expo-google-fonts/montserrat'
import { cssVars } from '@todago/config'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { vars } from 'nativewind'
import { useColorScheme, View } from 'react-native'

export default function RootLayout() {
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light'
  const [loaded] = useFonts({ Montserrat_800ExtraBold, Inter_400Regular })
  if (!loaded) return null
  return (
    <View style={[{ flex: 1 }, vars(cssVars(mode))]}>
      <Stack screenOptions={{ headerShown: false }} />
    </View>
  )
}
