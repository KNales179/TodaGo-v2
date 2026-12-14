import { describe, expect, it } from 'vitest'
import { signedDeliveryUrl, signParams } from '../../src/modules/uploads/cloudinary.ts'
import { seedAccount } from '../helpers/accounts.ts'
import { makeTestApp } from '../helpers/app.ts'
import { useTestDb } from '../helpers/db.ts'

useTestDb()

const CLOUD = { cloudName: 'todago-demo', apiKey: '123456', apiSecret: 's3cr3t' }

describe('Cloudinary signing', () => {
  it("signParams matches Cloudinary's documented example", () => {
    expect(signParams({ eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop', public_id: 'sample_image', timestamp: 1315060510 }, 'abcd')).toBe(
      'bfd09f95f331f558cbd1320e67aa8d488770583e',
    )
  })

  it('a private link is signed, depends on the secret, and expires in 10 minutes', () => {
    const at = new Date('2026-12-14T08:00:00Z')
    const a = signedDeliveryUrl(CLOUD, 'todago/id_photo/x/abc', at)
    expect(a.url).toMatch(/^https:\/\/api\.cloudinary\.com\/v1_1\/todago-demo\/image\/download\?/)
    expect(a.expiresAt).toBe('2026-12-14T08:10:00.000Z')
    expect(signedDeliveryUrl({ ...CLOUD, apiSecret: 'other' }, 'todago/id_photo/x/abc', at).url).not.toBe(a.url)
  })
})

describe('uploads', () => {
  it("sign gives the caller's own folder; private kinds are authenticated", async () => {
    const t = makeTestApp({ cloudinary: CLOUD })
    const d = await seedAccount(t.deps, 'driver')
    const res = await t.http.post('/v1/uploads/sign').set(d.auth).send({ purpose: 'id_photo' })
    expect(res.status).toBe(200)
    const s = res.body
    expect(s).toMatchObject({ cloudName: 'todago-demo', apiKey: '123456', folder: `todago/id_photo/${d.id}`, type: 'authenticated', timestamp: Math.floor(t.deps.now().getTime() / 1000) })
    expect(s.signature).toBe(signParams({ folder: s.folder, public_id: s.publicId, timestamp: s.timestamp, type: s.type }, 's3cr3t'))
    expect((await t.http.post('/v1/uploads/sign').set(d.auth).send({ purpose: 'gcash_qr' })).body.type).toBe('upload')
    expect((await t.http.post('/v1/uploads/sign').set(d.auth).send({ purpose: 'selfie_video' })).status).toBe(400)
  })

  it('no CLOUDINARY_URL → 503 uploads_disabled', async () => {
    const t = makeTestApp()
    const p = await seedAccount(t.deps, 'passenger')
    const res = await t.http.post('/v1/uploads/sign').set(p.auth).send({ purpose: 'discount_id' })
    expect(res.status).toBe(503)
    expect(res.body.error).toBe('uploads_disabled')
  })

  it("a document outside the caller's folder is refused; inside it is saved; an admin gets signed links", async () => {
    const t = makeTestApp({ cloudinary: CLOUD })
    const p = await seedAccount(t.deps, 'passenger')
    const other = await seedAccount(t.deps, 'passenger')
    const bad = await t.http.post('/v1/me/documents').set(p.auth).send({ purpose: 'discount_id', publicId: `todago/discount_id/${other.id}/abc` })
    expect(bad.status).toBe(400)
    expect(bad.body.error).toBe('bad_upload')
    const sneaky = await t.http.post('/v1/me/documents').set(p.auth).send({ purpose: 'discount_id', publicId: `todago/discount_id/${p.id}/../../x` })
    expect(sneaky.status).toBe(400)
    await t.http.post('/v1/me/documents').set(p.auth).send({ purpose: 'discount_id', publicId: `todago/discount_id/${p.id}/old1` }).expect(200)
    await t.http.post('/v1/me/documents').set(p.auth).send({ purpose: 'discount_id', publicId: `todago/discount_id/${p.id}/new2` }).expect(200)
    const admin = await seedAccount(t.deps, 'admin')
    const docs = (await t.http.get(`/v1/admin/accounts/${p.id}/documents`).set(admin.auth)).body.items
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({ purpose: 'discount_id', publicId: `todago/discount_id/${p.id}/new2` })
    expect(docs[0].url).toBe(signedDeliveryUrl(CLOUD, `todago/discount_id/${p.id}/new2`, t.deps.now()).url)
  })
})
