import { ARROW_PIN, brand, type Mode } from '@todago/config'
import Svg, { Path, Polygon } from 'react-native-svg'

/** The Arrow Pin mark, coloured from the brand tokens for the given mode. */
export function Logo({ size = 96, mode = 'light' }: { size?: number; mode?: Mode }) {
  const c = brand.colors[mode]
  return (
    <Svg viewBox={ARROW_PIN.viewBox} width={size} height={(size * 120) / 100} accessibilityLabel="TODA-GO">
      <Path d={ARROW_PIN.left} fill={c.primary} />
      <Path d={ARROW_PIN.right} fill={c.accent} />
      <Polygon points={ARROW_PIN.arrow} fill={c.bg} />
    </Svg>
  )
}
