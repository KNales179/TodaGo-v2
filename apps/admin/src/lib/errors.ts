// Plain English for every API error code the admin site can meet (spec §15). Unknown codes get a generic line.
const TEXT: Record<string, string> = {
  network: "Can't reach the server. Check your connection and try again.",
  signed_out: 'Your session ended. Please sign in again.',
  unauthenticated: 'Please sign in again.',
  forbidden: "You don't have permission to do that.",
  not_found: 'That record no longer exists.',
  conflict: 'Someone else changed this first. Refresh and try again.',
  validation_failed: 'Some fields need fixing.',
  bad_credentials: 'Wrong email or password.',
  mfa_invalid: "That code didn't work. Check the time on your phone and try the newest code.",
  too_many_tries: 'Too many tries. Wait a few minutes and try again.',
  rate_limited: 'Too many tries. Wait a few minutes and try again.',
  account_banned: 'This account is banned.',
  account_suspended: 'This account is suspended.',
  email_taken: 'An account with that email already exists.',
  cannot_remove_self: "You can't remove yourself.",
  last_super_admin: 'At least one super admin must remain.',
  already_member: 'That driver already belongs to a TODA.',
  not_restricted: 'That account is not restricted any more.',
  wrong_actor: "That ride can't be cancelled at this stage.",
  not_staff: 'This site is for TODA-GO staff.',
  internal: 'The server had a problem. Please try again.',
  wrong_state: 'This ride has already moved on.',
  invalid_transition: 'This ride has already moved on.',
}

/** Finer text for a 409 conflict that says why. */
const REASONS: Record<string, string> = {
  name_taken: 'Another TODA already has that name.',
  not_a_member: 'That driver is not a member of this TODA.',
}

export const GENERIC = 'Something went wrong. Please try again.'

export const errorText = (code: string): string => TEXT[code] ?? GENERIC

/** The message for anything thrown: the reason's text when the API gave one, else the code's. */
export function failureText(err: unknown): string {
  const reason = err && typeof err === 'object' && 'extra' in err ? (err.extra as { reason?: unknown }).reason : undefined
  if (typeof reason === 'string' && REASONS[reason]) return REASONS[reason]
  return errorText(codeOf(err))
}

/** The error code of anything thrown (ApiFailure has one; anything else is internal). */
export const codeOf = (err: unknown): string => (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string' ? err.code : 'internal')
