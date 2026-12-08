import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { KbArticleData, PageEnvelope, RichTextNode } from '../../../contract/dist/ts/contract-2026-11'
import { RichText, richTextHref, type RichTextComponents, type RichTextNodeProps } from '../rich-text'

function fixture(name: string): KbArticleData {
  const envelope = JSON.parse(readFileSync(join(import.meta.dir, `../../../contract/fixtures/2026-11/${name}.json`), 'utf8')) as PageEnvelope<'kb.article'>
  return envelope.data!
}

function html(value: RichTextNode, components?: RichTextComponents, className?: string): string {
  return renderToStaticMarkup(createElement(RichText, { value, components, className }))
}

const doc = (...content: RichTextNode[]): RichTextNode => ({ type: 'doc', content })
const p = (...content: RichTextNode[]): RichTextNode => ({ type: 'paragraph', content })
const text = (t: string, marks?: Partial<NonNullable<RichTextNode['marks']>>): RichTextNode =>
  marks ? { type: 'text', text: t, marks: { bold: false, italic: false, underline: false, strike: false, code: false, href: '', ...marks } } : { type: 'text', text: t }

describe('RichText', () => {
  it('renders every node of the article fixture as semantic elements', () => {
    const out = html(fixture('kb.article').article.body)
    expect(out.startsWith('<div class="hc-rt"><p>Your domain and your server')).toBe(true)
    expect(out).toContain('<a href="/help/dns/dns-records">Which DNS records do I need?</a>')
    expect(out).toContain('<h2 id="before-you-start">Before you start</h2>')
    expect(out).toContain('<h3 id="check-your-records">Check your records</h3>')
    expect(out).toContain('<h4 id="still-stuck">Still stuck?</h4>')
    expect(out).toContain('<ul><li><p>The <strong>IP address</strong> of your server')
    expect(out).toContain('<em>another company</em>')
    expect(out).toContain('<ol start="3"><li><p>Open the DNS settings')
    expect(out).toContain('<code>A</code>')
    expect(out).toContain(
      '<figure class="hc-rt-image"><img src="https://cdn.example.com/acme/kb/dns-panel.webp" alt="The DNS settings page with an A record filled in" width="1600" height="900" loading="lazy" decoding="async"/><figcaption>An A record for the bare domain.</figcaption></figure>',
    )
    expect(out).toContain('<div class="hc-rt-table"><table><tbody><tr><th>')
    expect(out).toContain('<td colSpan="3"><p><u>Leave every other record as it is.</u></p></td>')
    expect(out).toContain('<div class="hc-rt-callout" data-tone="warning" role="note"><p>Changes can take up to 24 hours to reach everyone. <strong><em>Waiting is normal</em></strong>')
    expect(out).toContain('<pre class="hc-rt-code" data-language="bash"><code>dig +short acme.test\ndig +short www.acme.test</code></pre>')
    expect(out).toContain("<blockquote><p>Both lines should print your server&#x27;s IP address.<br/>If they do not")
    expect(out).toContain('<hr/>')
    expect(out).toContain('<a href="https://www.icann.org/registrar-reports/accredited-list.html" rel="noopener noreferrer">the ICANN registrar list</a>')
    expect(out).toContain('<a href="/dashboard/tickets/new">open a ticket</a>')
    expect(out).toContain('<s>nameservers</s>')
  })

  it('renders the content of a node of a type it does not know', () => {
    const out = html(fixture('kb.article.minimal').article.body)
    expect(out).toBe(
      '<div class="hc-rt"><p>Refunds are made to the card or account you paid with.</p><p>This node is of a type the contract does not know yet: render its content.</p><p></p></div>',
    )
    expect(html(doc({ type: 'mention', text: '@support' } as RichTextNode))).toBe('<div class="hc-rt">@support</div>')
  })

  it('escapes text and never renders a link the contract does not allow', () => {
    expect(html(doc(p(text('<script>alert(1)</script>'))))).toBe('<div class="hc-rt"><p>&lt;script&gt;alert(1)&lt;/script&gt;</p></div>')
    for (const href of ['javascript:alert(1)', '//evil.example', '/\\evil.example', 'data:text/html,x', 'https://a.example/\u0000x']) {
      expect(html(doc(p(text('click', { href }))))).toBe('<div class="hc-rt"><p>click</p></div>')
    }
    expect(html(doc(p(text('mail', { href: 'mailto:help@acme.test' }))))).toBe('<div class="hc-rt"><p><a href="mailto:help@acme.test">mail</a></p></div>')
    expect(html(doc(p(text('below', { href: '#still-stuck' }))))).toBe('<div class="hc-rt"><p><a href="#still-stuck">below</a></p></div>')
  })

  it('nests marks in one order, the link outermost', () => {
    const all = text('x', { bold: true, italic: true, underline: true, strike: true, code: true, href: '/help' })
    expect(html(doc(p(all)))).toBe('<div class="hc-rt"><p><a href="/help"><code><strong><em><u><s>x</s></u></em></strong></code></a></p></div>')
  })

  it('keeps headings to h2–h4, callout tones to the known four, and spans above one', () => {
    expect(html(doc({ type: 'heading', level: 1, content: [text('A')] }))).toBe('<div class="hc-rt"><h2>A</h2></div>')
    expect(html(doc({ type: 'heading', level: 6, id: 'b', content: [text('B')] }))).toBe('<div class="hc-rt"><h2 id="b">B</h2></div>')
    expect(html(doc({ type: 'callout', tone: 'purple', content: [p(text('c'))] }))).toBe(
      '<div class="hc-rt"><div class="hc-rt-callout" data-tone="info" role="note"><p>c</p></div></div>',
    )
    expect(html(doc({ type: 'table', content: [{ type: 'table_row', content: [{ type: 'table_cell', colspan: 1, rowspan: 2, content: [p(text('d'))] }] }] }))).toBe(
      '<div class="hc-rt"><div class="hc-rt-table"><table><tbody><tr><td rowSpan="2"><p>d</p></td></tr></tbody></table></div></div>',
    )
    expect(html(doc({ type: 'image', alt: 'no source' }))).toBe('<div class="hc-rt"></div>')
    expect(html(doc({ type: 'ordered_list', start: 1, content: [{ type: 'list_item', content: [p(text('e'))] }] }))).toBe(
      '<div class="hc-rt"><ol><li><p>e</p></li></ol></div>',
    )
  })

  it('renders a node type with the component a template gives for it', () => {
    function Callout({ node, children }: RichTextNodeProps) {
      return createElement('aside', { 'data-kind': node.tone }, children)
    }
    function Text({ node, children }: RichTextNodeProps) {
      return createElement('span', { title: node.text }, children)
    }
    const out = html(doc({ type: 'callout', tone: 'tip' as never, content: [p(text('f', { bold: true }))] }), { callout: Callout, text: Text }, 'prose')
    expect(out).toBe('<div class="hc-rt prose"><aside data-kind="tip"><p><span title="f"><strong>f</strong></span></p></aside></div>')
  })
})

describe('richTextHref', () => {
  it('allows the addresses the contract allows', () => {
    for (const ok of ['https://a.example', 'http://a.example', 'HTTPS://A.EXAMPLE', 'mailto:a@b.example', 'tel:+15550100', '/help/x', '#top']) {
      expect(richTextHref(ok)).toBe(ok)
    }
    for (const no of ['', 'ftp://a.example', 'javascript:x', '//a.example', '/\\a', 'help/x', 'https://a.example/\n']) expect(richTextHref(no)).toBeNull()
  })
})
