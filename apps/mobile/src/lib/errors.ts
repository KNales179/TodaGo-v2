// API error codes as people read them (spec §14). KNOWN_CODES lists every code the API sends today.
import { hasKey, t } from './i18n/index.ts'

export const KNOWN_CODES = [
  'network', 'signed_out', 'internal', 'invalid_json', 'validation_failed', 'too_many_requests', 'unauthenticated', 'forbidden',
  'not_found', 'conflict', 'account_banned', 'account_suspended', 'bad_credentials', 'email_taken', 'email_unverified', 'bad_code',
  'code_expired', 'too_many_tries', 'resend_too_soon', 'refresh_invalid', 'refresh_reused', 'mfa_invalid', 'quote_expired', 'quote_used',
  'fare_changed', 'active_ride_exists', 'outside', 'no_road', 'no_route', 'invalid_distance', 'invalid_party_size', 'pack_missing',
  'not_allowed', 'wrong_actor', 'reason_required', 'offline', 'no_seats', 'offer_gone', 'driver_no_gcash', 'driver_unverified',
  'schedule_closed', 'has_active_rides', 'no_recent_fix', 'start_mismatch', 'not_gcash', 'nothing_pending', 'chat_closed',
  'already_rated', 'already_reported', 'already_member', 'appeal_pending', 'not_restricted', 'bad_upload', 'uploads_disabled',
  'demo_only', 'demo_locked',
] as const

export function errorMessage(code: string): string {
  const key = `err.${code}`
  return hasKey(key) ? t(key) : t('err.unknown')
}
