// The approvals page is the one place an operator looks when something waits:
// both queues (tool/command reviews and fence-out assets) render on one screen.
// The page itself is thin wiring over the two existing cards, so the smoke test
// pins the shell — both sections present, the page reachable under its own view
// id — while the cards keep their own suites.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let Approvals: React.ComponentType
let ConfirmProvider: React.ComponentType

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  const module = await server.ssrLoadModule('/src/views/Approvals.tsx')
  Approvals = module.Approvals
  const ui = await server.ssrLoadModule('/packages/ui/src/confirm-dialog.tsx')
  ConfirmProvider = ui.ConfirmProvider
})

after(async () => {
  await server?.close()
})

test('the approvals page carries both queues on one screen', () => {
  // useConfirm needs the app's provider, exactly as the shell mounts it.
  const html = renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(Approvals)),
  )
  assert.match(html, /审批/)
  assert.match(html, /工具与命令/)
  // 资产待审队列渲染为 FencePendingCard 自带的卡框与标题（不再套外层
  // Panel 造成双标题）。
  assert.match(html, /待审资产/)
  // The operator-facing contract stays on the page: an approval releases the
  // intercepted call or admits the asset — it is not an authorization edit.
  assert.match(html, /不改变授权边界/)
})

test('the 谁来判 row is three cells on one equal-height grid', () => {
  // 三格同一行的结构钉在标记上：一个 grid（lg 起三列）承载三个各自带 testid
  // 的格。把三格拆成两行、塞回一张卡或换成表格的改法都会在这里碎。
  const html = renderToStaticMarkup(
    React.createElement(ConfirmProvider, null, React.createElement(Approvals)),
  )
  assert.match(html, /data-testid="approvals-hub"/)
  assert.match(html, /lg:grid-cols-3/)
  assert.match(html, /data-testid="approvals-hub-judge"/)
  assert.match(html, /data-testid="approvals-hub-assets"/)
  assert.match(html, /data-testid="approvals-hub-jev"/)
  // 格头是三个域的名字；SSR 里数据未到，三格都以 Skeleton 占位（不放假状态），
  // 格一的数据态由 approvals-quick-panel.test 以真实组件喂断言。
  assert.match(html, /工具与命令/)
  assert.match(html, /待审资产/)
  assert.match(html, /JEV 接管/)
})

test('the project nav reaches the page under ?view=approvals', async () => {
  // The NAV array is the router's own source of view ids; a removed entry
  // would silently 404 the deep link and the rail button together.
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(fileURLToPath(new URL('../src/views/GraphView.tsx', import.meta.url)), 'utf8')
  assert.match(source, /\{ id: 'approvals', label: '审批', icon: ClipboardCheck \}/)
  assert.match(source, /'approvals', 'access'/)
  // VIEW_ALIASES is the single list of accepted view ids: without the entry,
  // the rail item renders but the click resolves nowhere — the reported
  // "无法点击".
  assert.match(source, /approvals: \{ view: 'approvals' \}/)
})

test('the overview header carries the quick entry wired to the approvals jump', async () => {
  // 态势页页头的快捷入口：按钮在 actions 里、跳转指向审批视图。计数本身
  // 由 approvals-hub.test（纯函数）与 approvals-quick-panel.test（面板）钉住。
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(fileURLToPath(new URL('../src/views/Overview.tsx', import.meta.url)), 'utf8')
  assert.match(source, /ApprovalsQuickEntry/)
  assert.match(source, /onNavigate\('approvals'\)/)
})
