import { ARROW_PIN, brand, type Mode } from '@todago/config'

/** The Arrow Pin mark. Colours come from the brand tokens for the given mode. */
export function Logo({ size = 48, mode = 'light' }: { size?: number; mode?: Mode }) {
  const c = brand.colors[mode]
  return (
    <svg viewBox={ARROW_PIN.viewBox} width={size} height={(size * 120) / 100} role="img" aria-label="TODA-GO">
      <path d={ARROW_PIN.left} fill={c.primary} />
      <path d={ARROW_PIN.right} fill={c.accent} />
      <polygon points={ARROW_PIN.arrow} fill={c.bg} />
    </svg>
  )
}
