// NativeWind (Tailwind 3) with the shared TODA-GO preset. Font names must match the families loaded by expo-font.
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  // 'class', not the default 'media': on web NativeWind sets the scheme itself on load and throws under 'media'.
  // The app picks its colours in src/lib/theme.ts and uses no dark: classes, so this changes nothing on phones.
  darkMode: 'class',
  presets: [require('nativewind/preset'), require('@todago/config/tailwind-preset')],
  theme: {
    extend: {
      fontFamily: {
        display: ['Montserrat_800ExtraBold'],
        title: ['Montserrat_700Bold'],
        body: ['Inter_400Regular'],
        medium: ['Inter_500Medium'],
        semibold: ['Inter_600SemiBold'],
      },
    },
  },
}
