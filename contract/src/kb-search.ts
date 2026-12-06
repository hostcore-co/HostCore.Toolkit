import type { KbArticleCard, KbCategoryRef, KbSearchError, KbSearchOutcome } from '../dist/ts/contract-2026-11'

/**
 * How a help centre search's answer becomes a KbSearchOutcome. The SDK's
 * searchKb uses it when the page does not provide window.hc.searchKb;
 * `fixtures/kb-search.json` holds its cases, for any other implementation
 * to match.
 *
 * The endpoint (`actions.kb_search`) takes `{ "query": "…" }` as JSON and
 * answers `{ "data": [{ "attributes": { "results": [...] } }] }`, each result
 * `{ id, title, url, excerpt, category: { id, name, url }, updated_at }`. A
 * failure answers a non-2xx status with `{ "error": { "message": "…" } }`.
 *
 * A result is kept only when its id and title are strings and its url is a
 * path on the store, so a template can link to it as it is; a category
 * whose url is not such a path is kept without its url.
 */

/** The codes this toolkit gives a KbSearchError. */
export type KbSearchErrorCode = 'invalid_query' | 'rate_limited' | 'unavailable' | 'failed'

const MESSAGES: Record<KbSearchErrorCode, string> = {
  invalid_query: 'Enter a few words to search for.',
  rate_limited: 'Too many searches. Wait a minute and try again.',
  unavailable: 'Search is not available here.',
  failed: 'The search failed. Please try again.',
}

/** The message a search that could not reach the platform at all is answered with. */
export const KB_SEARCH_UNREACHABLE = 'The search could not be reached. Check your connection and try again.'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A path on the store: it starts with one `/`, not `//` or `/\`. */
function isStorePath(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) && !/[\u0000-\u001f\u007f]/.test(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** A KbSearchError with the given code, and the message given or the standard one. */
export function kbSearchError(code: KbSearchErrorCode, message?: string): KbSearchError {
  return { status: 'error', code, message: message && message.trim() !== '' ? message : MESSAGES[code] }
}

function category(raw: unknown): KbCategoryRef {
  if (!isRecord(raw)) return { id: '', name: '', url: '' }
  return { id: text(raw.id), name: text(raw.name), url: isStorePath(raw.url) ? raw.url : '' }
}

function result(raw: Record<string, unknown>): KbArticleCard | null {
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || !isStorePath(raw.url)) return null
  return {
    id: raw.id,
    title: raw.title,
    url: raw.url,
    excerpt: text(raw.excerpt),
    category: category(raw.category),
    updated_at: text(raw.updated_at),
  }
}

function codeFor(status: number): KbSearchErrorCode {
  if (status === 400 || status === 422) return 'invalid_query'
  if (status === 429) return 'rate_limited'
  if (status === 404) return 'unavailable'
  return 'failed'
}

/**
 * The outcome of a help centre search from the endpoint's HTTP status and
 * its parsed JSON body (null when the body was not JSON).
 */
export function kbSearchOutcome(status: number, body: unknown): KbSearchOutcome {
  if (status < 200 || status > 299) {
    const message = isRecord(body) && isRecord(body.error) && typeof body.error.message === 'string' ? body.error.message : undefined
    return kbSearchError(codeFor(status), message)
  }
  const first = isRecord(body) && Array.isArray(body.data) ? body.data[0] : undefined
  const attributes = isRecord(first) ? first.attributes : undefined
  if (!isRecord(attributes) || !Array.isArray(attributes.results)) return kbSearchError('failed')
  const results = attributes.results.flatMap((r) => {
    const parsed = isRecord(r) ? result(r) : null
    return parsed ? [parsed] : []
  })
  return { status: 'ok', results }
}
