// POST /v1/quotes: the server's quote, the one that gets booked (spec §13).
import { QuoteBody } from '@todago/contracts'
import type { AppDeps } from '../../deps.ts'
import type { Registry } from '../../lib/rules.ts'
import { createQuote, toQuoteOut } from './quotes.service.ts'

export function quoteRoutes(r: Registry, deps: AppDeps): void {
  r.add({
    method: 'post',
    path: '/v1/quotes',
    rule: ['passenger'],
    status: 201,
    body: QuoteBody,
    handler: async ({ account, body }) => toQuoteOut(await createQuote(deps, account!.id, body)),
  })
}
