// Demo logins can't be locked out by a visitor (spec §16): status, verification, discount, removal and reset.
import type mongoose from 'mongoose'
import { fail } from '../../lib/errors.ts'
import { Account } from '../accounts/account.model.ts'

export async function assertNotDemoLogin(id: mongoose.Types.ObjectId | string): Promise<void> {
  if (await Account.exists({ _id: id, demo: { $ne: null } })) fail(403, 'demo_locked')
}
