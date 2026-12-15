// "Drop & ripple" for the web (locked brand motion, spec §15), with the same timeline as the phone:
//   0–420 ms the pin falls; 420–700 it squashes and bounces; 520–820 the arrow pops in; 600–1300 a ripple
//   spreads; 800–1250 the letters rise 40 ms apart; done at 1700. Then the pin floats while the server wakes.
// A click (or Enter/Space) skips. Reduced motion never shows it (the caller checks).
import { ARROW_PIN } from '@todago/config'

const WORD = 'TODA-GO'.split('')

export function Intro({ onSkip, idle, waking }: { onSkip: () => void; idle: boolean; waking: boolean }) {
  return (
    <button
      type="button"
      onClick={onSkip}
      aria-label="Skip intro"
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-bg font-body"
      data-testid="intro"
    >
      <span className="relative block h-[158px] w-[112px]">
        <span className="intro-ring absolute bottom-2 left-0 block h-[39px] w-[112px] rounded-full border-[3px] border-primary" />
        <span className={`absolute bottom-3 left-[31px] block h-[10px] w-[50px] rounded-full bg-ink/20 ${idle ? 'intro-shadow' : ''}`} />
        <span className={`intro-pin absolute left-0 top-0 block ${idle ? 'intro-float' : ''}`}>
          <svg viewBox={ARROW_PIN.viewBox} width={112} height={134} aria-hidden>
            <path d={ARROW_PIN.left} className="fill-primary" />
            <path d={ARROW_PIN.right} className="fill-accent" />
            <polygon points={ARROW_PIN.arrow} className="intro-arrow fill-bg" />
          </svg>
        </span>
      </span>
      <span className="mt-4 flex font-display text-heading font-extrabold text-primary" aria-hidden>
        {WORD.map((ch, i) => (
          <span key={i} className="intro-letter inline-block" style={{ animationDelay: `${800 + i * 40}ms` }}>
            {ch}
          </span>
        ))}
      </span>
      <span className="sr-only">TODA-GO</span>
      <span className="mt-6 h-6 text-caption text-muted" role="status">
        {waking ? 'Waking the server…' : ''}
      </span>
    </button>
  )
}
