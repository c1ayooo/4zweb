import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import react from '@vitejs/plugin-react-swc'
import { createTestServer } from './helpers/vite.ts'

// 技能详情弹层：文件来源给 SKILL.md 原文；引擎内置没有磁盘文件，必须给出
// 原因说明而不是静默空白。@cyber/ui 的 Dialog 是 Radix portal，测试像
// goal-editor-dialog.test.ts 一样把 kit 桩成原生元素，只驱动组件自己的状态。
const uiStub = {
  name: 'stub-cyber-ui',
  enforce: 'pre' as const,
  resolveId(id: string) { return id === '@cyber/ui' ? '\0stub-cyber-ui' : null },
  load(id: string) {
    if (id !== '\0stub-cyber-ui') return null
    return [
      "import React from 'react'",
      "export const Badge = ({ children }) => React.createElement('span', null, children)",
      "export const Button = ({ children, ...props }) => React.createElement('button', props, children)",
      "export const Callout = ({ children }) => React.createElement('div', null, children)",
      "export const Dialog = ({ open, children }) => open ? React.createElement('div', { role: 'dialog' }, children) : null",
      "export const DialogContent = ({ children }) => React.createElement('div', null, children)",
      "export const DialogHeader = ({ children }) => React.createElement('div', null, children)",
      "export const DialogTitle = ({ children }) => React.createElement('h2', null, children)",
      "export const DialogDescription = ({ children }) => React.createElement('p', null, children)",
      "export const DialogFooter = ({ children }) => React.createElement('div', null, children)",
      "export const SkeletonList = ({ count }) => React.createElement('div', null, `loading ${count}`)",
    ].join('\n')
  },
}

let server: Awaited<ReturnType<typeof createTestServer>>
let SkillDetailDialog: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined

before(async () => {
  server = await createTestServer({
    configFile: false,
    root: fileURLToPath(new URL('..', import.meta.url)),
    plugins: [react(), uiStub],
    esbuild: false,
    resolve: {
      alias: [{ find: '@', replacement: fileURLToPath(new URL('../src', import.meta.url)) }],
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
  })
  SkillDetailDialog = (await server.ssrLoadModule('/src/components/SkillDetailDialog.tsx')).SkillDetailDialog
  api = (await server.ssrLoadModule('/src/lib/api.ts')).api
})
afterEach(async () => { await act(async () => { renderer?.unmount(); renderer = undefined }) })
after(async () => { await server?.close() })

async function open(name: string, detail: unknown) {
  api.skillDetail = async (asked: string) => {
    assert.equal(asked, name, 'the dialog fetches the row it was opened for')
    return detail
  }
  await act(async () => {
    renderer = create(React.createElement(SkillDetailDialog, { name, onClose: () => {} }))
  })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  return JSON.stringify(renderer!.toJSON())
}

test('文件来源的详情给 SKILL.md 原文与可用性信息', async () => {
  const text = await open('recon-notes', {
    name: 'recon-notes', description: '整理侦察记录', source: 'embedded', usage: 'preloaded',
    nodes: ['scan-1'], location: '/data/skills/recon-notes/SKILL.md',
    content: '---\nname: recon-notes\ndescription: 整理侦察记录\n---\n\n正文',
  })
  assert.ok(text.includes('SKILL.md 原文'), 'the raw body section is labelled')
  assert.ok(text.includes('正文'), 'the body text is rendered')
  assert.ok(text.includes('平台内嵌'), 'the source badge uses the disambiguated label')
  assert.ok(text.includes('随 run 预载'), 'the usage badge is shown')
  assert.ok(text.includes('scan-1'), 'the node list is shown')
})

test('引擎内置的详情没有原文，展示原因说明而不是静默空白', async () => {
  const text = await open('audit-workflow', {
    name: 'audit-workflow', description: '审计工作流', source: 'builtin', usage: 'preloaded',
    nodes: ['scan-1'], reason: '引擎内置技能：正文编译在引擎 bundle 里，实例磁盘上没有文件',
  })
  assert.ok(text.includes('编译在引擎 bundle'), 'builtin rows explain why the body is missing')
  // 「SKILL.md 原文」也出现在弹层描述文案里；正文节的标题是独立的文本节点。
  assert.ok(!text.includes('["SKILL.md 原文"]'), 'builtin rows render no raw-body section')
})

test('详情请求失败时展示错误而不是空白', async () => {
  api.skillDetail = async () => { throw new Error('boom') }
  await act(async () => {
    renderer = create(React.createElement(SkillDetailDialog, { name: 'gone', onClose: () => {} }))
  })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
  const text = JSON.stringify(renderer!.toJSON())
  assert.ok(text.includes('读取技能详情失败'), 'the failure is announced')
  assert.ok(text.includes('boom'), 'with the backend message')
})
