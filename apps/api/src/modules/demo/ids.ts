// Fixed ids for seeded records (spec §16): the same key always gives the same ObjectId, so a visitor's access
// token (which names the account id) stays valid across the nightly reset.
import { createHash } from 'node:crypto'
import mongoose from 'mongoose'

export const demoId = (key: string) => new mongoose.Types.ObjectId(createHash('sha1').update(`todago-demo:${key}`).digest('hex').slice(0, 24))
