import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestServer } from './helpers/vite.ts'
import type { SettingsView } from '../src/lib/types.ts'

// The MCP page's visibility model: unconfigured = disabled, and a configured
// server is visible to every session on the same scan node (a process-level
// command registry), not only to one role. These are the mental-model lines an
// operator needs before enabling MCP for the first time. The panel is rendered
// without the <Page> frame; the static markup is enough for these sentences.

let server: Awaited<ReturnType<typeof createTestServer>>
let McpPanel: React.ComponentType<any>

function settingsView(over: Partial<SettingsView> = {}): SettingsView {
  return {
    base_url: 'http://gw/v1', model: 'm', api_key_set: true, configured: true, path: 'x',
    mcp_servers: undefined, search_has_key: false, search_key_count: 0,
    ...over,
  }
}

function asyncState(data: SettingsView): any {
  return {
    data, error: undefined, loading: false, refreshing: false, updatedAt: Date.now(),
    reload() {}, setData() {}, revalidate() {},
  }
}

after(async () => {
  await server?.close()
})

async function render(data: SettingsView) {
  if (!server) {
    server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
    McpPanel = (await server.ssrLoadModule('/src/views/Mcp.tsx')).McpPanel
  }
  return renderToStaticMarkup(React.createElement(McpPanel, { settings: asyncState(data) }))
}

test('configured MCP servers show their count and the node-wide visibility rule', async () => {
  const text = await render(settingsView({
    mcp_servers: {
      playwright: { command: 'npx', args: ['-y', '@playwright/mcp'] },
      idamcp: { url: 'https://mcp.example/sse' },
    },
  }))
  assert.ok(text.includes('已配置 2 个 MCP 服务器'), text)
  assert.ok(text.includes('同一 scan 节点上的指挥官和执行者共享这些服务器'), text)
})

test('no MCP configuration is shown as disabled instead of an error', async () => {
  const text = await render(settingsView())
  assert.ok(text.includes('MCP 未启用'), text)
  assert.ok(text.includes('同一 scan 节点上的指挥官和执行者共享这些服务器'), text)
  assert.ok(!text.includes('已配置 0 个'), text)
  assert.ok(!text.includes('text-destructive'), text)
})
