// Email codes (spec §12, kept: 6 digits). Stored only as an HMAC bound to purpose and account.
import { createHmac, randomInt } from 'node:crypto'
import type { Config } from '../config.ts'

export type CodePurpose = 'verify_email' | 'reset_password' | 'change_payout'

export const newEmailCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

export const hashEmailCode = (cfg: Pick<Config, 'codeSecret'>, purpose: CodePurpose, accountId: string, code: string) =>
  createHmac('sha256', cfg.codeSecret).update(`${purpose}:${accountId}:${code}`).digest('hex')
