// DeleteProjectDialog 的接线契约。Radix Dialog 需要 portal 与 focus 管理，
// 无 DOM 的 web 测试环境渲染不出来（renderToStaticMarkup 同样不行），所以
// 这一条是刻意的源码级断言：两个保留选项的默认态、勾选状态进入删除请求
// 的路径、回执交由 deleteReceipt 呈现——请求形状本身由 delete-dialog.test.ts
// 在 api 层钉住。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

test('the delete dialog wires retention into the request and defaults both boxes off', async () => {
  const src = await readFile(fileURLToPath(new URL('../src/components/DeleteProjectDialog.tsx', import.meta.url)), 'utf8')
  assert.ok(src.includes('保留漏洞库条目'), 'the keep-vulns choice must be offered')
  assert.ok(src.includes('同时删除导出包'), 'the delete-exports choice must be offered')
  assert.ok(src.includes('useState(false)'), 'both choices default unchecked')
  assert.ok(src.includes('useState<ProjectDeleteReceipt | null>(null)'), 'the receipt is the success view state')
  assert.ok(src.includes('api.deleteProject(project.id, { keepVulns, deleteExports })'), 'checkbox state must reach the request')
  assert.ok(src.includes('deleteReceipt(receipt)'), 'the success view must render through the shared receipt formatter')
})
