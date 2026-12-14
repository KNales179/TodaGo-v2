// Reading and editing one's own account, in fixed output shapes (never raw records).
import type { DriverOut, MeOut, PassengerOut, PatchMeBody } from '@todago/contracts'
import mongoose from 'mongoose'
import { fail } from '../../lib/errors.ts'
import { Account, toAccountOut, type AccountDoc } from './account.model.ts'
import { DriverProfile, PassengerProfile, type DriverDoc, type PassengerDoc } from './profiles.model.ts'

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)
const idOrNull = (v: unknown) => (v ? String(v) : null)

export const toPassengerOut = (p: PassengerDoc): PassengerOut => ({
  name: p.name,
  phone: p.phone,
  emergencyContact: p.emergencyContact?.name ? { name: p.emergencyContact.name, phone: p.emergencyContact.phone ?? '' } : null,
  discount: { kind: (p.discount?.kind ?? null) as PassengerOut['discount']['kind'], status: (p.discount?.status ?? 'none') as PassengerOut['discount']['status'], validUntil: iso(p.discount?.validUntil) },
})

export const toDriverOut = (d: DriverDoc): DriverOut => ({
  name: d.name,
  phone: d.phone,
  licenseNo: d.licenseNo,
  plate: d.plate,
  trikeColor: d.trikeColor,
  capacity: d.capacity as 4 | 6,
  todaId: idOrNull(d.todaId),
  isPresident: d.isPresident,
  verification: { status: (d.verification?.status ?? 'pending') as DriverOut['verification']['status'], reviewedBy: idOrNull(d.verification?.reviewedBy), note: d.verification?.note ?? null },
  payout: { gcashNumber: d.payout?.gcashNumber ?? null },
})

/** A 24-hex id as an ObjectId, or 404: a malformed id names nothing. */
export function objectId(id: string): mongoose.Types.ObjectId {
  if (!/^[a-f0-9]{24}$/i.test(id)) fail(404, 'not_found')
  return new mongoose.Types.ObjectId(id)
}

export async function loadMe(accountId: string): Promise<MeOut> {
  const account = await Account.findById(accountId).lean<AccountDoc>()
  if (!account) fail(404, 'not_found')
  const [passenger, driver] = await Promise.all([
    PassengerProfile.findOne({ accountId }).lean<PassengerDoc>(),
    DriverProfile.findOne({ accountId }).lean<DriverDoc>(),
  ])
  return {
    account: { ...toAccountOut(account), displayName: account.displayName ?? null },
    ...(passenger ? { passenger: toPassengerOut(passenger) } : {}),
    ...(driver ? { driver: toDriverOut(driver) } : {}),
  }
}

/** Applies only the fields each profile owns; protected fields never reach here (the schema drops them). */
export async function patchMe(accountId: string, body: PatchMeBody): Promise<MeOut> {
  const shared: Record<string, unknown> = {}
  if (body.name !== undefined) shared.name = body.name
  if (body.phone !== undefined) shared.phone = body.phone
  const passenger: Record<string, unknown> = { ...shared }
  if (body.emergencyContact !== undefined) passenger.emergencyContact = body.emergencyContact
  const driver: Record<string, unknown> = { ...shared }
  if (body.trikeColor !== undefined) driver.trikeColor = body.trikeColor
  if (body.payout !== undefined) driver['payout.gcashNumber'] = body.payout.gcashNumber
  await Promise.all([
    Object.keys(passenger).length ? PassengerProfile.updateOne({ accountId }, { $set: passenger }) : null,
    Object.keys(driver).length ? DriverProfile.updateOne({ accountId }, { $set: driver }) : null,
    body.name !== undefined ? Account.updateOne({ _id: accountId, roles: { $in: ['admin', 'superAdmin'] } }, { displayName: body.name }) : null,
  ])
  return loadMe(accountId)
}
