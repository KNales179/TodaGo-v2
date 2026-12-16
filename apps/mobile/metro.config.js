// Expo's default config already handles pnpm monorepos (watch folders, node_modules paths).
const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

const config = getDefaultConfig(__dirname)
module.exports = withNativeWind(config, { input: './src/global.css' })
