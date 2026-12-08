import type { Action, KbSearchOutcome } from '../../contract/dist/ts/contract-2026-11'
import { KB_SEARCH_UNREACHABLE, kbSearchError, kbSearchOutcome } from '../../contract/src/kb-search'

/**
 * What a store page offers for help centre search, as `window.hc.searchKb`.
 * The platform's own script provides it on a live store, so the request and
 * the answer can change with the platform rather than with a template's
 * bundle. It takes the visitor's query and resolves to a KbSearchOutcome; it
 * never rejects.
 */
export interface PageKbSearch {
  searchKb(query: string): Promise<KbSearchOutcome>
}

function isOutcome(value: unknown): value is KbSearchOutcome {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (v.status === 'ok') return Array.isArray(v.results)
  return v.status === 'error' && typeof v.code === 'string' && typeof v.message === 'string'
}

function pageSearch(): PageKbSearch['searchKb'] | null {
  const hc = (globalThis as { hc?: Partial<PageKbSearch> }).hc
  return hc && typeof hc.searchKb === 'function' ? hc.searchKb.bind(hc) : null
}

/**
 * Searches the store's help centre with its search action, from
 * `useAction('kb_search')`, and resolves to the matching articles or a typed
 * failure; it never rejects. `undefined` for the action (a store with no
 * help centre) resolves to the error `unavailable`.
 *
 * On a store page it asks the page's own `window.hc.searchKb(query)`; where
 * the page has none, as in hct dev, it requests the action itself. Either
 * way a template never sees the endpoint's request or answer.
 */
export async function searchKb(action: Action | undefined, query: string): Promise<KbSearchOutcome> {
  if (!action) return kbSearchError('unavailable')
  const page = pageSearch()
  if (page) {
    try {
      const outcome: unknown = await page(query)
      if (isOutcome(outcome)) return outcome
    } catch {
      // The page's search follows the same contract: a failure is an outcome.
    }
    return kbSearchError('failed')
  }
  let response: Response
  try {
    response = await fetch(action.url, {
      method: action.method,
      credentials: 'same-origin',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    })
  } catch {
    return kbSearchError('failed', KB_SEARCH_UNREACHABLE)
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    body = null
  }
  return kbSearchOutcome(response.status, body)
}
