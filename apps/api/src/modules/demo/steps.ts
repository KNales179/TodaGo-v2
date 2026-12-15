// The demo's sweep steps (spec §16): the reset first, so a fresh seed is what the bot sees.
import { sweepSteps } from '../../lib/sweep.ts'
import { demoBot } from './bot.ts'
import { demoReset } from './reset.ts'

sweepSteps.push({ name: 'demoReset', run: demoReset }, { name: 'demoBot', run: demoBot })
