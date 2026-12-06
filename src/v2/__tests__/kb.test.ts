import { afterEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateType } from '../../../contract/src/validate'
import { searchKb } from '../kb'

const ACTION = { method: 'POST' as const, url: '/api/v1/public/kb/search' }
const CASES = JSON.parse(readFileSync(join(import.meta.dir, '../../../contract/fixtures/kb-search.json'), 'utf8')) as {
  name: string
  status: number
  body: unknown
  outcome: unknown
}[]

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
  delete (globalThis as { hc?: unknown }).hc
})

/** Replaces fetch with one answering `status` and `body`, recording each request. */
function answer(status: number, body: unknown): { url: string; init: RequestInit }[] {
  const seen: { url: string; init: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init })
    return new Response(body === null ? 'not json' : JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return seen
}

describe('searchKb() without the page providing it', () => {
  it('posts the query to the action and resolves to each fixture outcome', async () => {
    expect(CASES.length).toBeGreaterThan(0)
    for (const c of CASES) {
      const seen = answer(c.status, c.body)
      const outcome = await searchKb(ACTION, 'dns')
      expect([c.name, outcome] as unknown[]).toEqual([c.name, c.outcome])
      expect(validateType('2026-11', 'KbSearchOutcome', outcome)).toEqual([])
      expect(seen).toHaveLength(1)
      expect(seen[0]!.url).toBe(ACTION.url)
      expect(seen[0]!.init.method).toBe('POST')
      expect(JSON.parse(String(seen[0]!.init.body))).toEqual({ query: 'dns' })
    }
  })

  it('resolves to a failure when the request cannot be made', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('offline')
    }) as unknown as typeof fetch
    expect(await searchKb(ACTION, 'dns')).toEqual({
      status: 'error',
      code: 'failed',
      message: 'The search could not be reached. Check your connection and try again.',
    })
  })

  it('resolves to unavailable for a store with no help centre', async () => {
    const seen = answer(200, null)
    expect(await searchKb(undefined, 'dns')).toEqual({ status: 'error', code: 'unavailable', message: 'Search is not available here.' })
    expect(seen).toEqual([])
  })
})

describe('searchKb() on a page that provides window.hc.searchKb', () => {
  it("uses the page's search and makes no request of its own", async () => {
    const seen = answer(500, null)
    const queries: string[] = []
    const outcome = { status: 'ok' as const, results: [] }
    ;(globalThis as { hc?: unknown }).hc = { searchKb: async (q: string) => (queries.push(q), outcome) }
    expect(await searchKb(ACTION, 'dns')).toEqual(outcome)
    expect(queries).toEqual(['dns'])
    expect(seen).toEqual([])
  })

  it('turns a page search that rejects or answers something else into a failure', async () => {
    ;(globalThis as { hc?: unknown }).hc = { searchKb: async () => Promise.reject(new Error('no')) }
    expect(await searchKb(ACTION, 'dns')).toMatchObject({ status: 'error', code: 'failed' })
    ;(globalThis as { hc?: unknown }).hc = { searchKb: async () => ({ data: [] }) }
    expect(await searchKb(ACTION, 'dns')).toMatchObject({ status: 'error', code: 'failed' })
  })
})
