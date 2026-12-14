// Expo's default config already handles pnpm monorepos (watch folders, node_modules paths).
const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

module.exports = withNativeWind(getDefaultConfig(__dirname), { input: './src/global.css' })
