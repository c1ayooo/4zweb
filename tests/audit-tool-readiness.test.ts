// The toolbox's audit readiness block (components/AuditToolReadiness.tsx).
//
// Pinned: the block renders nothing at all for a project without audit
// intents (no reserved space), one row per used kind with every required tool
// named, missing tools marked 缺, the radare2 note only where it belongs, and
// an unreadable catalogue shown as its reason — never as ready.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import { parseArsenalList } from '../src/lib/arsenal.ts'
import type { AuditToolNeeds } from '../src/lib/audit-tools.ts'
import type { ToolCatalog } from '../src/lib/types.ts'
import { allInstalled, auditNeeds, sourceToolsOnly } from './helpers/audit-fixtures.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let AuditToolReadiness: React.ComponentType<any>

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  AuditToolReadiness = (await server.ssrLoadModule('/src/components/AuditToolReadiness.tsx')).AuditToolReadiness
})

after(async () => {
  await server?.close()
})

function html(needs: AuditToolNeeds | null, catalog: ToolCatalog | null): string {
  return renderToStaticMarkup(
    React.createElement(AuditToolReadiness, {
      needs,
      catalogView: catalog
        ? { kind: 'live', catalog: parseArsenalList(catalog.output ?? '') }
        : { kind: 'unavailable', reason: '本机宿主未配置' },
    }),
  )
}

/** The rendered words: SSR splits adjacent text nodes with comments, so
 *  assertions read the stripped text, not the markup. */
function text(markup: string): string {
  return markup.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '')
}

test('a project without audit intents renders nothing — no reserved space', () => {
  assert.equal(html({ kinds: [], requirements: auditNeeds.requirements }, sourceToolsOnly), '')
  assert.equal(html(null, null), '')
})

test('each used kind lists its tools; missing ones carry 缺', () => {
  const words = text(html(auditNeeds, sourceToolsOnly))
  assert.match(words, /审计工具就绪/)
  assert.match(words, /节点上的路径/)
  assert.match(words, /二进制样本路径/)
  assert.match(words, /rg 15\.2\.0/)
  assert.match(words, /capa · 缺/)
  assert.match(words, /floss · 缺/)
  // The ready source row names its tools without a 缺 mark.
  const sourceRow = words.slice(words.indexOf('节点上的路径'), words.indexOf('二进制样本路径'))
  assert.doesNotMatch(sourceRow, /缺/)
})

test('all tools installed renders every name with its version, no 缺 marks', () => {
  const words = text(html(auditNeeds, allInstalled))
  for (const wanted of ['rg 15.2.0', 'ast-grep 0.45.3', 'osv-scanner 2.6.0', 'capa 9.4.0', 'floss 3.1.1']) {
    assert.ok(words.includes(wanted), `missing ${wanted}`)
  }
  assert.doesNotMatch(words, /· 缺/)
})

test('the radare2 note shows once and only with the binary row', () => {
  const words = text(html(auditNeeds, sourceToolsOnly))
  assert.equal((words.match(/radare2 在 Arsenal 目录只有 Windows 版本/g) ?? []).length, 1)
})

test('an unreadable catalogue shows the reason instead of claiming readiness', () => {
  const words = text(html(auditNeeds, null))
  assert.match(words, /本机宿主未配置/)
  assert.doesNotMatch(words, /· 缺/)
})
