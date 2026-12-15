// Expo's default config already handles pnpm monorepos (watch folders, node_modules paths).
const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

const config = getDefaultConfig(__dirname)
// The bundled town pack (spec §16): .pak files ship as opaque assets, read as bytes on first open.
config.resolver.assetExts.push('pak')

module.exports = withNativeWind(config, { input: './src/global.css' })
