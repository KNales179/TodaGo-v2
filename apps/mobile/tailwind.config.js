// NativeWind (Tailwind 3) with the shared TODA-GO preset. Font names must match the families loaded by expo-font.
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset'), require('@todago/config/tailwind-preset')],
  theme: {
    extend: {
      fontFamily: {
        display: ['Montserrat_800ExtraBold'],
        body: ['Inter_400Regular'],
      },
    },
  },
}
