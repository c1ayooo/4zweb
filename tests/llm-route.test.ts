// 工单 08 的接缝：账号链纯函数 + 组件真渲染。
// 纯函数：分组、状态判定、写体构造（点行/上移/停用/新增各自的 PUT 请求体）。
// 渲染：RouteList 直接喂文档（不经 Portal、不发请求）；LlmRouteSwitcher 在
// 未托管时渲染为空——单号部署的页头与从前一致。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { LlmRouteView } from '../src/lib/types.ts'

let server: Awaited<ReturnType<typeof createTestServer>>
let RouteList: React.ComponentType<any>
let LlmRouteSwitcher: React.ComponentType<any>
let lib: typeof import('../src/lib/llm-route.ts')

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  lib = await server.ssrLoadModule('/src/lib/llm-route.ts')
  RouteList = (await server.ssrLoadModule('/src/components/LlmRouteSwitcher.tsx')).RouteList
  LlmRouteSwitcher = (await server.ssrLoadModule('/src/components/LlmRouteSwitcher.tsx')).LlmRouteSwitcher
})

after(async () => {
  await server?.close()
})

// 链：A 家（conn-a）a1/a2，B 家（conn-b）b1；a1 是当前，a2 在冷却。
function view(over: Partial<LlmRouteView> = {}): LlmRouteView {
  const future = new Date(Date.now() + 3600_000).toISOString()
  return {
    connections: [
      { id: 'conn-a', label: 'A 家', base_url: 'https://a.example.com/v1', provider: 'openai', model: 'model-a' },
      { id: 'conn-b', label: 'B 家', base_url: 'https://b.example.com/v1', model: 'model-b' },
    ],
    keys: [
      { id: 'a1', connection_id: 'conn-a', label: 'A1 主号', hint: '····1111' },
      { id: 'a2', connection_id: 'conn-a', label: 'A2', hint: '····2222' },
      { id: 'b1', connection_id: 'conn-b', label: 'B1', hint: '····3333' },
    ],
    run: {
      applied_key: 'a1',
      tracker: { a2: { trips: 1, cooldown_until: future, last_error: 'insufficient_quota' } },
    },
    managed: true,
    current: { key_id: 'a1', label: 'A1 主号', configured: true },
    ...over,
  }
}

test('分组保持链序并按连接聚合', () => {
  const groups = lib.routeGroups(view())
  assert.equal(groups.length, 2)
  assert.equal(groups[0].connection.id, 'conn-a')
  assert.deepEqual(groups[0].rows.map((r: any) => r.key.id), ['a1', 'a2'])
  assert.deepEqual(groups[1].rows.map((r: any) => r.key.id), ['b1'])
})

test('状态判定：当前、冷却带时间、停用', () => {
  const v = view()
  const rows = lib.routeGroups(v).flatMap((g: any) => g.rows)
  assert.equal(rows[0].state, 'current')
  assert.equal(rows[1].state, 'cooldown')
  assert.match(rows[1].cooldownLabel, /^\d{2}:\d{2}$/)
  const disabled = lib.keyRow(view({
    keys: [ { id: 'a1', connection_id: 'conn-a', label: 'A1', hint: '', disabled: true } ],
    current: { key_id: '', configured: false },
  }), { id: 'a1', connection_id: 'conn-a', label: 'A1', hint: '', disabled: true })
  assert.equal(disabled.state, 'disabled')
})

test('点行 = 手动指定：写体带 pinned，secret 全部留空', () => {
  const body = lib.pinBody(view(), 'b1')
  assert.equal(body.pinned, 'b1')
  for (const k of body.keys) assert.equal(k.api_key, undefined)
  assert.equal(body.keys.length, 3)
})

test('上移只交换同连接相邻项，b1 无法越过家界', () => {
  const upB1 = lib.moveKey(view(), 'b1', -1)
  assert.deepEqual(upB1.keys.map((k) => k.id), ['a1', 'a2', 'b1']) // 家界：不动
  const upA2 = lib.moveKey(view(), 'a2', -1)
  assert.deepEqual(upA2.keys.map((k) => k.id), ['a2', 'a1', 'b1'])
})

test('停用当前号会同步清 pinned；恢复不清', () => {
  const off = lib.toggleKey(view(), 'a1', true)
  assert.equal(off.pinned, '')
  const v = view({ pinned: 'b1' })
  assert.equal(lib.toggleKey(v, 'a1', true).pinned, 'b1')
})

test('添加号挂在所属连接的块尾并带上 secret', () => {
  const body = lib.appendKey(view(), { connectionId: 'conn-a', label: 'A3', apiKey: 'sk-new' })
  assert.deepEqual(body.keys.map((k) => k.id), ['a1', 'a2', 'k4', 'b1'])
  const fresh = body.keys.find((k) => k.label === 'A3')
  assert.equal(fresh?.api_key, 'sk-new')
  assert.equal(fresh?.connection_id, 'conn-a')
})

test('恢复自动清 pinned，严格钉住随之失效', () => {
  const v = view({ pinned: 'b1', strict_pin: true })
  const body = lib.autoBody(v)
  assert.equal(body.pinned, '')
  assert.equal(body.strict_pin, false)
})

test('严格钉住写体：只在手动指定下开启，secret 留空', () => {
  const v = view({ pinned: 'b1' })
  const on = lib.strictBody(v, true)
  assert.equal(on.strict_pin, true)
  assert.equal(on.pinned, 'b1')
  for (const k of on.keys) assert.equal(k.api_key, undefined)
  // 关闭
  assert.equal(lib.strictBody(on, false).strict_pin, false)
})

test('RouteList 渲染：分组、当前徽章、冷却徽章、aria-current', async () => {
  const v = view()
  const html = renderToStaticMarkup(
    React.createElement(RouteList, {
      view: v,
      groups: lib.routeGroups(v),
      readonly: false,
      onPin: () => {}, onAuto: () => {}, onMove: () => {}, onToggle: () => {}, onStrict: () => {},
    }),
  )
  assert.match(html, /A 家/)
  assert.match(html, /B 家/)
  assert.match(html, /当前/)
  assert.match(html, /aria-current="true"/)
  assert.match(html, /冷却/)
  assert.match(html, /····1111/)
  assert.ok(!html.includes('sk-'))
})

test('严格钉住开关只在手动指定时出现，开启时显示后果说明', async () => {
  const render = (v: LlmRouteView) =>
    renderToStaticMarkup(
      React.createElement(RouteList, {
        view: v,
        groups: lib.routeGroups(v),
        readonly: false,
        onPin: () => {}, onAuto: () => {}, onMove: () => {}, onToggle: () => {}, onStrict: () => {},
      }),
    )
  assert.ok(!render(view()).includes('严格钉住'))
  const pinned = view({ pinned: 'b1', strict_pin: true })
  const html = render(pinned)
  assert.match(html, /严格钉住/)
  assert.match(html, /不会自动换号/)
})

test('未托管时页头入口不渲染', () => {
  const html = renderToStaticMarkup(React.createElement(LlmRouteSwitcher))
  assert.equal(html, '')
})
