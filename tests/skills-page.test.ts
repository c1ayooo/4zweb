import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { createTestServer } from './helpers/vite.ts'

// 技能页：按来源分组、触发方式徽标、运行节点、解析问题与可删除行。数据由
// api.skills 打桩，不发真请求；删除/上传的交互由页面自己的状态承担。

let server: Awaited<ReturnType<typeof createTestServer>>
let Skills: React.ComponentType<any>
let ConfirmProvider: React.ComponentType<any>
let api: any
let renderer: ReactTestRenderer | undefined

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
  Skills = (await server.ssrLoadModule('/src/views/Skills.tsx')).Skills
  ConfirmProvider = (await server.ssrLoadModule('@cyber/ui')).ConfirmProvider
  api = (await server.ssrLoadModule('/src/lib/api.ts')).api
})

after(async () => {
  await act(async () => { renderer?.unmount() })
  await server?.close()
})

async function mount() {
  api.skills = async () => ({
    skills: [
      { name: 'recon-notes', description: '整理侦察记录', source: 'embedded', usage: 'preloaded', nodes: ['scan-1'], location: 'embedded/recon-notes.md', deletable: false },
      { name: 'operator-skill', description: '操作员技能', source: 'operator', usage: 'on-demand', nodes: [], location: '/data/skills/operator-skill.md', deletable: true },
      { name: 'broken-skill', description: '解析失败示例', source: 'uploaded', usage: 'slash', nodes: ['scan-2'], location: '/data/skills/broken-skill.md', deletable: true, diagnostics: ['frontmatter 缺少 name'] },
      { name: 'project-skill', description: '项目技能', source: 'project', usage: 'on-demand', nodes: ['scan-2'], location: 'project/skills/project-skill.md', deletable: true },
      { name: 'builtin-skill', description: '引擎内置', source: 'builtin', usage: 'preloaded', nodes: ['scan-1'], location: 'builtin/skill.md', deletable: false },
    ],
  })
  await act(async () => {
    renderer?.unmount()
    renderer = create(React.createElement(ConfirmProvider, null, React.createElement(Skills)))
  })
  return JSON.stringify(renderer!.toJSON())
}

test('技能按五个来源分组，并显示触发方式与可用节点', async () => {
  const text = await mount()
  for (const label of ['内嵌', '操作员（--skills）', '实例上传', '项目上传', '引擎内置']) {
    assert.ok(text.includes(label), `group ${label} present`)
  }
  assert.ok(text.indexOf('内嵌') < text.indexOf('操作员（--skills）'), 'groups keep the fixed order')
  assert.ok(text.includes('随 run 预载'))
  assert.ok(text.includes('模型按需读取'))
  assert.ok(text.includes('会话内 /skill: 展开'))
  assert.ok(text.includes('scan-1'))
  assert.ok(text.includes('未在运行节点上发现'), 'a server with no node says so instead of an empty cell')
})

test('解析问题醒目列出，只有 deletable 的行有删除按钮', async () => {
  const text = await mount()
  assert.ok(text.includes('解析问题'))
  assert.ok(text.includes('frontmatter 缺少 name'))
  const deleteButtons = renderer!.root.findAll((node) => (
    typeof node.type === 'string' && String(node.props['aria-label'] ?? '').startsWith('删除技能')
  ))
  assert.deepEqual(deleteButtons.map((node: any) => node.props['aria-label']), [
    '删除技能 operator-skill',
    '删除技能 broken-skill',
    '删除技能 project-skill',
  ])
  assert.ok(renderer!.root.findAllByProps({ 'aria-label': '技能名称' }).length === 0, 'the upload dialog is closed by default')
})
