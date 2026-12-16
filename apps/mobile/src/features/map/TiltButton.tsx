// Sakto's 3D button: tilts the map and remembers the choice in the phone's settings.
import { Pressable } from 'react-native'
import { Txt } from '../../components/ui/index.ts'
import { setPrefs } from '../../lib/prefs.ts'
import { useT } from '../../lib/theme.ts'

export function TiltButton({ tilt }: { tilt: boolean }) {
  const t = useT()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(tilt ? 'map.flat' : 'map.tilt')}
      onPress={() => void setPrefs({ mapTilt: !tilt })}
      className="absolute bottom-4 right-4 h-11 min-w-11 items-center justify-center rounded-full border border-line bg-surface px-3"
      hitSlop={8}
    >
      <Txt weight="semibold">{tilt ? '2D' : '3D'}</Txt>
    </Pressable>
  )
}
