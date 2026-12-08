import type { KbSearchOutcome } from '../dist/ts/contract-2026-11'

/**
 * The cases of kbSearchOutcome, published as `fixtures/kb-search.json`: the
 * HTTP status and JSON body the help centre search endpoint answers, and the
 * KbSearchOutcome a template receives for it. `hct contract generate`
 * checks each case against kbSearchOutcome and the contract.
 */

export interface KbSearchCase {
  name: string
  status: number
  body: unknown
  outcome: KbSearchOutcome
}

const DNS = { id: '1849000000000000010', name: 'Domains', url: '/help/domains' }

const POINT = {
  id: '1849000000000000101',
  title: 'Point your domain at your server',
  url: '/help/domains/point-your-domain',
  excerpt: 'Set two DNS records at your registrar and wait for them to spread.',
  category: DNS,
  updated_at: '2026-11-20T09:30:00Z',
}

const TRANSFER = {
  id: '1849000000000000102',
  title: 'Transfer a domain to us',
  url: '/help/domains/transfer-a-domain',
  excerpt: '',
  category: DNS,
  updated_at: '2026-11-18T14:00:00Z',
}

export const KB_SEARCH_CASES: readonly KbSearchCase[] = [
  {
    name: 'two articles, best match first',
    status: 200,
    body: { data: [{ type: 'kb_search', id: 'store_acme', attributes: { results: [POINT, TRANSFER] }, relationships: null }] },
    outcome: { status: 'ok', results: [POINT, TRANSFER] },
  },
  {
    name: 'nothing matched',
    status: 200,
    body: { data: [{ attributes: { results: [] } }] },
    outcome: { status: 'ok', results: [] },
  },
  {
    name: 'a result without a title, or whose url is not a path on the store, is left out',
    status: 200,
    body: {
      data: [
        {
          attributes: {
            results: [
              { id: '1', url: '/help/domains/untitled', category: DNS },
              { ...POINT, url: 'https://elsewhere.example/help' },
              { ...POINT, url: '//elsewhere.example/help' },
              { id: '2', title: 'Plain', url: '/help/general/plain', category: { id: '3', name: 'General', url: 'javascript:void(0)' } },
            ],
          },
        },
      ],
    },
    outcome: {
      status: 'ok',
      results: [{ id: '2', title: 'Plain', url: '/help/general/plain', excerpt: '', category: { id: '3', name: 'General', url: '' }, updated_at: '' }],
    },
  },
  {
    name: 'a query the platform cannot search',
    status: 400,
    body: { error: { code: 'invalid_input', message: 'Enter at most 200 characters.' } },
    outcome: { status: 'error', code: 'invalid_query', message: 'Enter at most 200 characters.' },
  },
  {
    name: 'too many searches',
    status: 429,
    body: null,
    outcome: { status: 'error', code: 'rate_limited', message: 'Too many searches. Wait a minute and try again.' },
  },
  {
    name: 'a store with no help centre',
    status: 404,
    body: { error: { code: 'not_found', message: '' } },
    outcome: { status: 'error', code: 'unavailable', message: 'Search is not available here.' },
  },
  {
    name: 'a failure on the platform',
    status: 503,
    body: { error: { code: 'unavailable', message: 'Search is down for maintenance.' } },
    outcome: { status: 'error', code: 'failed', message: 'Search is down for maintenance.' },
  },
  {
    name: 'an answer in a form the page cannot read',
    status: 200,
    body: { results: [] },
    outcome: { status: 'error', code: 'failed', message: 'The search failed. Please try again.' },
  },
]
