// The asset label editor renders from the record it is given: labels plus a
// remove control per label and one add field when the node has an asset row;
// a node with no record (facts/traffic only) is read-only. The component is
// rendered for real, per the repo's testing rule.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let AssetTags: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  AssetTags = (await server.ssrLoadModule('/src/components/assets/AssetTags.tsx')).AssetTags
})

after(async () => {
  await server?.close()
})

test('an asset row shows its labels with remove controls and one add field', () => {
  const html = renderToStaticMarkup(
    React.createElement(AssetTags, {
      tags: ['被动测绘', '来源:shodan'],
      assetId: 'as_fixture',
      onChanged: () => {},
    }),
  )
  assert.match(html, /标签/)
  assert.match(html, /被动测绘/)
  assert.match(html, /来源:shodan/)
  assert.match(html, /aria-label="移除标签 被动测绘"/)
  assert.match(html, /aria-label="移除标签 来源:shodan"/)
  assert.match(html, /aria-label="新标签"/)
})

test('a node with no asset record is read-only', () => {
  const html = renderToStaticMarkup(React.createElement(AssetTags, { tags: ['被动测绘'] }))
  assert.match(html, /被动测绘/)
  assert.doesNotMatch(html, /移除标签/)
  assert.doesNotMatch(html, /新标签/)
})

test('no labels and no record render nothing', () => {
  const html = renderToStaticMarkup(React.createElement(AssetTags, {}))
  assert.equal(html, '')
})
