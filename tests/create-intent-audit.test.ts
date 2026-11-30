// The create-intent dialog's audit fields (lib/intent-form.ts + the dialog
// wiring).
//
// Two contracts are pinned here. First, the dialog's local validation repeats
// the create API's rejection reasons verbatim, so the form and the server
// refuse an illegal target with the same sentence. Second, one picker controls
// both the type and the audit target form: a plain choice sends no kind, an
// audit choice sends kind + exactly one target field, and an empty target
// never reaches the API.
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import react from '@vitejs/plugin-react-swc'
import { createTestServer } from './helpers/vite.ts'

// @cyber/ui's Dialog and Select are Radix portals and need a DOM; stub the kit
// down to native elements and test this component's own validation/wiring.
// Select maps to a native select so onValueChange can be driven from tests.
const uiStub = {
  name: 'stub-cyber-ui',
  enforce: 'pre' as const,
  resolveId(id: string) { return id === '@cyber/ui' ? '\0stub-cyber-ui' : null },
  load(id: string) {
    if (id !== '\0stub-cyber-ui') return null
    return [
      "import React from 'react'",
      "export const Button = ({ children, variant, size, ...props }) => React.createElement('button', props, children)",
      "export const Dialog = ({ open, children }) => open ? React.createElement('div', { role: 'dialog' }, children) : null",
      "export const DialogContent = ({ children }) => React.createElement('div', null, children)",
      "export const DialogHeader = ({ children }) => React.createElement('div', null, children)",
      "export const DialogTitle = ({ children }) => React.createElement('h2', null, children)",
      "export const DialogDescription = ({ children }) => React.createElement('p', null, children)",
      "export const DialogFooter = ({ children }) => React.createElement('div', null, children)",
      "export const Field = ({ label, hint, error, children }) => React.createElement('label', null, label, children, error || hint || null)",
      "export const Input = (props) => React.createElement('input', props)",
      "export const Textarea = (props) => React.createElement('textarea', props)",
      "export const Select = ({ value, onValueChange, children }) => React.createElement('select', { value, onChange: (e) => onValueChange(e.target.value) }, children)",
      "export const SelectTrigger = ({ children }) => React.createElement('div', null, children)",
      "export const SelectValue = ({ placeholder }) => React.createElement('span', null, placeholder || null)",
      "export const SelectContent = ({ children }) => React.createElement(React.Fragment, null, children)",
      "export const SelectItem = ({ value, children }) => React.createElement('option', { value }, children)",
    ].join('\n')
  },
}

let server: Awaited<ReturnType<typeof createTestServer>>
let renderer: ReactTestRenderer | undefined
let CreateIntentDialog: any, api: any
let intentForm: typeof import('../src/lib/intent-form.ts')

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
  CreateIntentDialog = (await server.ssrLoadModule('/src/components/CreateIntentDialog.tsx')).CreateIntentDialog
  intentForm = (await server.ssrLoadModule('/src/lib/intent-form.ts')) as typeof import('../src/lib/intent-form.ts')
  const mod = await server.ssrLoadModule('/src/lib/api.ts')
  api = mod.api
  // The dialog needs one bound node before it lets a submit through.
  api.nodes = async () => ({ nodes: [{ id: 'local', bound: true }] })
})

afterEach(async () => {
  await act(async () => { renderer?.unmount(); renderer = undefined })
})

after(async () => {
  await server.close()
})

function textContent(node: any): string {
  if (node == null) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textContent).join('')
  if (typeof node === 'object') return textContent(node.children)
  return ''
}

function pageText(): string {
  return textContent(renderer!.toJSON())
}

function button(label: string) {
  const found = renderer!.root.findAll(
    (n) => n.type === 'button' && textContent(n.children).includes(label),
  )
  assert.ok(found.length > 0, `missing button ${label}`)
  return found[found.length - 1]
}

async function mount() {
  await act(async () => {
    renderer = create(
      React.createElement(CreateIntentDialog, {
        open: true,
        onOpenChange() {},
        onCreated() {},
      }),
    )
  })
}

async function pickType(value: string) {
  // The dialog has two selects (type and node); every test picks the type
  // once, so the picker still holds 'plain' when it is located.
  const select = renderer!.root.findAllByType('select').find((n) => n.props.value === 'plain')
  assert.ok(select, 'type picker select not found')
  await act(async () => { select.props.onChange({ target: { value } }); await Promise.resolve() })
}

// ---- the pure validation: same sentences as the create API ----

test('the three target kinds validate, and the request carries exactly one field', () => {
  const values = { node_path: ' /srv/app ', git_url: ' https://example.com/app.git ', binary_path: ' /samples/app.exe ' }
  for (const kind of ['node_path', 'git_url', 'binary_path'] as const) {
    assert.equal(intentForm.validateAuditTarget(kind, values[kind]), null, kind)
    assert.deepEqual(intentForm.auditTargetRequest(kind, values[kind]), { [kind]: values[kind].trim() })
  }
})

test('an empty target repeats the API refusal verbatim', () => {
  assert.equal(
    intentForm.validateAuditTarget('node_path', '   '),
    '审计目标三选一：node_path / git_url / binary_path 必须恰好填一个',
  )
})

test('the Git shape rule and its wording match the API on the same examples', () => {
  for (const good of ['https://example.com/org/app.git', 'http://example.com/a.git', 'ssh://git@example.com/a.git', 'git@example.com:org/app.git']) {
    assert.equal(intentForm.validateAuditTarget('git_url', good), null, good)
  }
  for (const bad of ['example.com/org/app.git', 'ftp://example.com/a.git', 'git@:app.git']) {
    const reason = intentForm.validateAuditTarget('git_url', bad)
    assert.match(reason!, /git_url 只接受 http\(s\):\/\/ 或 ssh 形态的 Git 地址/, bad)
    assert.match(reason!, new RegExp(bad.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
})

test('the picker value splits into the request kind and target kind', () => {
  assert.deepEqual(intentForm.intentTypeFromPicker('plain'), { audit: false, targetKind: 'node_path' })
  assert.deepEqual(intentForm.intentTypeFromPicker('audit_git_url'), { audit: true, targetKind: 'git_url' })
})

// ---- the dialog wiring ----

test('a plain creation sends no kind and no target, and succeeds', async () => {
  let body: any
  api.createIntent = async (b: any) => { body = b; return { id: 'in_new' } }
  await mount()
  await act(async () => {
    renderer!.root.findByProps({ placeholder: '例如：验证 /admin 越权读取订单' }).props.onChange({ target: { value: '查一遍' } })
  })
  await act(async () => { button('创建').props.onClick(); await Promise.resolve() })
  assert.equal(body.kind, undefined)
  assert.equal(body.audit_target, undefined)
})

test('an audit intent with an empty target is refused locally with the API wording', async () => {
  let calls = 0
  api.createIntent = async () => { calls++; return { id: 'in_new' } }
  await mount()
  await act(async () => {
    renderer!.root.findByProps({ placeholder: '例如：验证 /admin 越权读取订单' }).props.onChange({ target: { value: '审一遍' } })
  })
  await pickType('audit_node_path')
  await act(async () => { button('创建').props.onClick(); await Promise.resolve() })
  assert.equal(calls, 0)
  // 空值现场加场景化前缀，接口拒绝原文跟在后面（逐字一致契约不变）。
  assert.match(pageText(), /目标值不能为空：审计目标三选一：node_path \/ git_url \/ binary_path 必须恰好填一个/)
})

test('an audit intent with a target sends kind and exactly one target field', async () => {
  const bodies: any[] = []
  api.createIntent = async (b: any) => { bodies.push(b); return { id: 'in_new' } }
  await mount()
  await act(async () => {
    renderer!.root.findByProps({ placeholder: '例如：验证 /admin 越权读取订单' }).props.onChange({ target: { value: '审一遍' } })
  })
  await pickType('audit_git_url')
  // A badly shaped Git address is refused locally with the API's sentence.
  const input = renderer!.root.findByProps({ placeholder: 'https://example.com/org/app.git' })
  await act(async () => { input.props.onChange({ target: { value: 'example.com/org/app.git' } }) })
  await act(async () => { button('创建').props.onClick(); await Promise.resolve() })
  assert.equal(bodies.length, 0)
  assert.match(pageText(), /只接受 http\(s\):\/\/ 或 ssh 形态的 Git 地址/)
  // 前缀只给空值现场；点名非法值的拒绝句不加。
  assert.ok(!pageText().includes('目标值不能为空'), 'the shape refusal names the value, no empty-prefix')
  // A well-formed address goes through as kind + one target field.
  await act(async () => { input.props.onChange({ target: { value: 'ssh://git@example.com/org/app.git' } }) })
  await act(async () => { button('创建').props.onClick(); await Promise.resolve() })
  assert.equal(bodies.length, 1)
  assert.equal(bodies[0].kind, 'audit')
  assert.deepEqual(bodies[0].audit_target, { git_url: 'ssh://git@example.com/org/app.git' })
})
