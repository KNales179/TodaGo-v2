import { cssVars } from '@todago/config'

/** Writes the brand's CSS variables for light and dark into a <style> tag. */
export function installTheme(doc: Document = document) {
  const block = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ')
  const style = doc.createElement('style')
  style.textContent = `:root { ${block(cssVars('light'))} } @media (prefers-color-scheme: dark) { :root { ${block(cssVars('dark'))} } }`
  doc.head.appendChild(style)
}
