// Shared Tailwind preset for the admin (Tailwind 4 via @config) and the app (NativeWind).
// Colours point at CSS variables set per mode (see cssVars in src/brand.ts).
const tokens = require('./src/tokens.json')

const colors = {}
for (const t of Object.keys(tokens.light)) colors[t] = `rgb(var(--color-${t}) / <alpha-value>)`

module.exports = {
  theme: {
    extend: {
      colors,
      fontFamily: {
        display: ['Montserrat', 'sans-serif'],
        body: ['Inter', 'sans-serif'],
      },
      fontSize: {
        heading: ['28px', { lineHeight: '1.15' }],
        section: ['20px', { lineHeight: '1.25' }],
        body: ['16px', { lineHeight: '1.5' }],
        caption: ['13px', { lineHeight: '1.4' }],
      },
    },
  },
}
