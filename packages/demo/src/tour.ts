// The tour step picker (spec §16), shared by the phone and the admin site.
export interface TourStep {
  id: string
  target: string
}

/** The first step at or after `from` whose target is showing; steps before `from` never come back. */
export function tourStep<S extends TourStep>(script: S[], from: number, visible: (target: string) => boolean): { step: S; index: number } | null {
  for (let i = Math.max(0, from); i < script.length; i++) if (visible(script[i]!.target)) return { step: script[i]!, index: i }
  return null
}
