import { createElement, Fragment, type ComponentType, type ReactNode } from 'react'
import type { RichTextMarks, RichTextNode } from '../../contract/dist/ts/contract-2026-11'

/** What a component that renders one kind of node receives. */
export interface RichTextNodeProps {
  /** The node, with every key its type uses. */
  node: RichTextNode
  /**
   * What RichText would put inside the node's element: its content rendered,
   * or for text, the text with its marks. Nothing for an image, a rule or a
   * line break.
   */
  children?: ReactNode
}

/** The node types a template can render itself, each with its own component. */
export type RichTextComponents = Partial<Record<RichTextKnownType, ComponentType<RichTextNodeProps>>>

/** The node types RichText knows. */
export type RichTextKnownType =
  | 'paragraph'
  | 'heading'
  | 'bullet_list'
  | 'ordered_list'
  | 'list_item'
  | 'blockquote'
  | 'code_block'
  | 'horizontal_rule'
  | 'image'
  | 'callout'
  | 'table'
  | 'table_row'
  | 'table_header'
  | 'table_cell'
  | 'text'
  | 'hard_break'

export interface RichTextProps {
  /** The tree to render, such as `data.article.body`. */
  value: RichTextNode
  /** Components for the node types you render yourself; the rest render as RichText does. */
  components?: RichTextComponents
  /** Added to the class of the element that holds it all, after `hc-rt`. */
  className?: string
}

const TONES = new Set(['info', 'success', 'warning', 'danger'])

/**
 * Whether a link may be rendered: an https or http URL, a mailto: or tel:
 * address, a path on the store (not `//` or `/\`), or a #fragment, with no
 * control character anywhere.
 */
export function richTextHref(href: string): string | null {
  if (href === '' || /[\u0000-\u001f\u007f]/.test(href)) return null
  if (/^(https?:\/\/|mailto:|tel:)/i.test(href) || /^\/(?![/\\])/.test(href) || href.startsWith('#')) return href
  return null
}

function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href)
}

function marked(text: string, marks: RichTextMarks | undefined): ReactNode {
  if (!marks) return text
  let out: ReactNode = text
  if (marks.strike) out = createElement('s', null, out)
  if (marks.underline) out = createElement('u', null, out)
  if (marks.italic) out = createElement('em', null, out)
  if (marks.bold) out = createElement('strong', null, out)
  if (marks.code) out = createElement('code', null, out)
  const href = richTextHref(marks.href ?? '')
  if (href !== null) out = createElement('a', isExternal(href) ? { href, rel: 'noopener noreferrer' } : { href }, out)
  return out
}

function headingLevel(level: number | undefined): 2 | 3 | 4 {
  return level === 3 || level === 4 ? level : 2
}

function span(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 1 ? value : undefined
}

/** The element RichText renders for a node of a type it knows, around what goes inside it. */
function element(node: RichTextNode, inside: ReactNode): ReactNode {
  switch (node.type) {
    case 'paragraph':
      return createElement('p', null, inside)
    case 'heading':
      return createElement(`h${headingLevel(node.level)}`, node.id ? { id: node.id } : null, inside)
    case 'bullet_list':
      return createElement('ul', null, inside)
    case 'ordered_list':
      return createElement('ol', typeof node.start === 'number' && node.start !== 1 ? { start: node.start } : null, inside)
    case 'list_item':
      return createElement('li', null, inside)
    case 'blockquote':
      return createElement('blockquote', null, inside)
    case 'code_block':
      return createElement(
        'pre',
        { className: 'hc-rt-code', ...(node.language ? { 'data-language': node.language } : {}) },
        createElement('code', null, inside),
      )
    case 'horizontal_rule':
      return createElement('hr')
    case 'image':
      if (!node.src) return null
      return createElement(
        'figure',
        { className: 'hc-rt-image' },
        createElement('img', {
          src: node.src,
          alt: node.alt ?? '',
          ...(node.width ? { width: node.width } : {}),
          ...(node.height ? { height: node.height } : {}),
          loading: 'lazy',
          decoding: 'async',
        }),
        node.caption ? createElement('figcaption', null, node.caption) : null,
      )
    case 'callout':
      return createElement('div', { className: 'hc-rt-callout', 'data-tone': TONES.has(node.tone ?? '') ? node.tone : 'info', role: 'note' }, inside)
    case 'table':
      return createElement('div', { className: 'hc-rt-table' }, createElement('table', null, createElement('tbody', null, inside)))
    case 'table_row':
      return createElement('tr', null, inside)
    case 'table_header':
    case 'table_cell':
      return createElement(node.type === 'table_header' ? 'th' : 'td', { colSpan: span(node.colspan), rowSpan: span(node.rowspan) }, inside)
    case 'text':
      return inside
    case 'hard_break':
      return createElement('br')
    default:
      return inside
  }
}

const NO_CONTENT = new Set(['horizontal_rule', 'image', 'hard_break'])

function renderNode(node: RichTextNode, components: RichTextComponents, key: number | string): ReactNode {
  let inside: ReactNode = null
  if (node.type === 'text') inside = marked(node.text ?? '', node.marks)
  else if (node.type === 'code_block') inside = (node.content ?? []).map((n) => n.text ?? '').join('')
  else if (!NO_CONTENT.has(node.type)) {
    const children = (node.content ?? []).map((child, i) => renderNode(child, components, i))
    inside = node.text ? [node.text, ...children] : children
  }
  const own = components[node.type as RichTextKnownType]
  if (own) return createElement(own, { key, node, children: inside })
  return createElement(Fragment, { key }, element(node, inside))
}

/**
 * Renders a rich text tree, such as a help article's body, as plain semantic
 * elements: p, h2–h4 (with the heading's id), ul, ol, li, blockquote,
 * pre.hc-rt-code, hr, figure.hc-rt-image, div.hc-rt-callout (data-tone),
 * div.hc-rt-table around a table, and strong, em, u, s, code and a for
 * marks; all inside div.hc-rt. Style them from your stylesheet. A link to
 * another site gets rel="noopener noreferrer", and a link whose address is
 * not one the contract allows renders as its text.
 *
 * Every element is built here, so no HTML from the platform reaches the
 * page. A node of a type RichText does not know renders its content without
 * an element of its own. Pass `components` to render a type yourself:
 * `<RichText value={body} components={{ callout: MyCallout }} />`.
 */
export function RichText({ value, components = {}, className }: RichTextProps): ReactNode {
  return createElement('div', { className: className ? `hc-rt ${className}` : 'hc-rt' }, renderNode(value, components, 0))
}
