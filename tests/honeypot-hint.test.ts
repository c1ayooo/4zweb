// The honeypot hint's rendering contract (4zweb AGENTS: render the component
// and assert the markup) plus the placement contract: the asset table row, the
// drawer, the graph inspector and the run stream use the same two components.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { AssetHoneypot } from '../src/lib/types.ts'

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url)), 'utf8')

let server: Awaited<ReturnType<typeof createTestServer>>
let HoneypotBadge: React.ComponentType<{ hint?: AssetHoneypot; className?: string }>
let HoneypotSection: React.ComponentType<{ hint: AssetHoneypot }>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/components/assets/HoneypotHint.tsx')
  HoneypotBadge = module.HoneypotBadge
  HoneypotSection = module.HoneypotSection
})

after(async () => {
  await server?.close()
})

const hint: AssetHoneypot = {
  score: 0.9,
  targets: [{
    target: '10.0.0.5:8080',
    score: 0.9,
    tool: 'gogo',
    run_id: 'r_1',
    at: '2026-12-01T10:00:00Z',
    hits: [{
      id: 'glastopf_default_page',
      name: 'Glastopf',
      confidence: 0.9,
      matches: [{ field: 'http_body', pattern: 'My Resource/', value: 'welcome My Resource/' }],
    }, {
      // A signature a lower-scoring run added: it must keep its own run link
      // instead of inheriting the target's highest-score source.
      id: 'hfish_default_web_xjs',
      name: 'HFish',
      confidence: 0.85,
      tool: 'spray',
      run_id: 'r_2',
      at: '2026-12-01T10:05:00Z',
      matches: [{ field: 'http_body', pattern: 'x.js', value: 'x.js' }],
    }],
  }],
}

test('the badge appears only with a hint and names the score and signature', () => {
  assert.equal(renderToStaticMarkup(React.createElement(HoneypotBadge, {})), '')
  assert.equal(renderToStaticMarkup(React.createElement(HoneypotBadge, { hint: { score: 0.9, targets: [] } })), '')
  const html = renderToStaticMarkup(React.createElement(HoneypotBadge, { hint }))
  assert.ok(html.includes('疑似蜜罐'))
  assert.ok(html.includes('title="最高 0.90 · Glastopf、HFish"'), html)
})

test('the evidence block lists the target, source, signature and every match', () => {
  const html = renderToStaticMarkup(React.createElement(HoneypotSection, { hint }))
  for (const text of [
    '疑似蜜罐', '最高 0.90', '10.0.0.5:8080', 'gogo', '?view=runs&amp;run=r_1',
    'Glastopf', 'glastopf_default_page', 'HTTP 正文：welcome My Resource/',
    // The lower-scoring run's signature keeps its own source link.
    'HFish', 'spray', '?view=runs&amp;run=r_2',
  ]) {
    assert.ok(html.includes(text), `missing ${text} in ${html}`)
  }
  // One block, no explanatory paragraph: the heading is the only prose.
  assert.ok(!html.includes('说明'), 'the block grew an explanation paragraph')
})

test('an empty hint renders no block', () => {
  assert.equal(renderToStaticMarkup(React.createElement(HoneypotSection, { hint: { score: 0.9, targets: [] } })), '')
})

test('the asset table row, drawer and graph inspector use the components', () => {
  const page = read('views/Assets.tsx')
  assert.match(page, /import \{ HoneypotBadge, HoneypotSection \} from '@\/components\/assets\/HoneypotHint'/)
  assert.ok(page.includes('<HoneypotBadge hint={row.honeypot}'))
  assert.ok(page.includes('<HoneypotSection hint={row.honeypot}'))
  assert.ok(page.includes('<HoneypotBadge hint={host.honeypot}'))
  const panel = read('components/assets/AssetGraphPanel.tsx')
  assert.ok(panel.includes('<HoneypotBadge hint={node.honeypot}'))
  assert.ok(panel.includes('<HoneypotSection hint={node.honeypot}'))
})

test('the run stream labels the new journal row as a hint, not a failure', () => {
  const stream = read('components/RunEventStream.tsx')
  assert.match(stream, /const honeypot = first\.kind === 'honeypot'/)
  assert.match(stream, /honeypot \? '蜜罐提示'/)
  assert.match(stream, /honeypot \? 'secondary'/)
})

test('the API types carry the display-only hint on every asset surface', () => {
  const types = read('lib/types.ts')
  assert.match(types, /export interface AssetHoneypot\b/)
  assert.match(types, /honeypot\?: AssetHoneypot/)
})
