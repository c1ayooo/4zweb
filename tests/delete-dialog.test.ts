// 删除项目的保留选择：请求必须显式携带 vulns/exports（缺了服务端 400，
// 见外壳 deleteProject 契约），默认是「漏洞库随删、导出包保留」；成功回执
// 逐类呈现结果，部分失败不能显示成全部成功。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ApiError, api } from '../src/lib/api.ts'
import { deleteReceipt } from '../src/lib/deleteReceipt.ts'
import type { ProjectDeleteReceipt } from '../src/lib/types.ts'

test('deleteProject declares retention explicitly; defaults are purge vulns, keep exports', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalFetch = globalThis.fetch
  const calls: string[] = []
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/g/' } } })
  globalThis.fetch = async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
    return new Response('{"deleted":"p_x","projects":0,"vulns_purged":2}')
  }
  try {
    await api.deleteProject('p_x')
    await api.deleteProject('p_x', { keepVulns: true })
    await api.deleteProject('p_x', { keepVulns: true, deleteExports: true })
    assert.deepEqual(calls, [
      'DELETE /api/projects/p_x?confirm=p_x&vulns=purge&exports=keep',
      'DELETE /api/projects/p_x?confirm=p_x&vulns=keep&exports=keep',
      'DELETE /api/projects/p_x?confirm=p_x&vulns=keep&exports=purge',
    ])
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

const receipt: ProjectDeleteReceipt = {
  deleted: 'p_x',
  projects: 0,
  vulns_purged: 2,
  exports_deleted: 3,
}

test('the receipt says what happened per category', () => {
  const { lines } = deleteReceipt(receipt)
  assert.ok(lines.some(l => l.includes('漏洞库') && l.includes('2')), `vuln line missing: ${lines.join(' / ')}`)
  assert.ok(lines.some(l => l.includes('导出包') && l.includes('3')), `export line missing: ${lines.join(' / ')}`)
})

test('kept entries are described as kept, not as purged', () => {
  const { lines } = deleteReceipt({ deleted: 'p_x', projects: 0, vulns_kept: 5 })
  assert.ok(lines.some(l => l.includes('保留') && l.includes('5')), `keep line missing: ${lines.join(' / ')}`)
  assert.ok(!lines.some(l => l.includes('漏洞库已删除')), `must not claim deletion: ${lines.join(' / ')}`)
})

// exports=keep 是默认且安静：不产生一行「保留了 0 个导出包」的噪声。
test('kept exports stay silent', () => {
  const { lines } = deleteReceipt({ deleted: 'p_x', projects: 0, vulns_purged: 1 })
  assert.ok(!lines.some(l => l.includes('导出包')), `export line must be absent: ${lines.join(' / ')}`)
})

// 会话清理没有选项、必然执行：0 条也点名，回答「会话轨迹还在不在」。
test('the session purge is always named, even at zero', () => {
  const { lines } = deleteReceipt({ deleted: 'p_x', projects: 0, sessions_purged: 0 })
  assert.ok(lines.some(l => l.includes('Hub 会话') && l.includes('0')), `session line missing: ${lines.join(' / ')}`)
})

// 部分失败原样透传：树已删是事实，列出的每一项都没有发生，不能吞掉。
test('partial failures pass through verbatim', () => {
  const result = deleteReceipt({
    deleted: 'p_x',
    projects: 0,
    vulns_kept: 1,
    errors: ['账本 schema 删除失败：no such schema', '导出包删除失败：permission denied'],
  })
  assert.equal(result.errors.length, 2)
  assert.ok(result.errors[0].includes('账本 schema'))
  assert.ok(result.errors[1].includes('导出包'))
})

// ApiError 的错误文案前缀由调用方加（「删除失败：…」），客户端不吞状态码。
test('a failed delete surfaces the server reason', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalFetch = globalThis.fetch
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/g/' } } })
  globalThis.fetch = async () => new Response('{"error":"目录没删干净：EBUSY"}', { status: 500 })
  try {
    await assert.rejects(api.deleteProject('p_x'), (e: unknown) => {
      return e instanceof ApiError && e.message.includes('目录没删干净')
    })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
