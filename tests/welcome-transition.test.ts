// 登录转场的触发与节流契约（lib/welcome.ts）。
//
// 转场是 UI 规范 §11.3 的唯一动效例外，所以它的门必须钉死：
//   - 表单登录成功的 ?welcome=1 回跳是首要信号（外壳 no-referrer 时
//     document.referrer 恒空，这个回归曾让转场永远不播）；
//   - 触发信号只有三条：URL 参数、跳登录前的显式标记、/login 来路；
//   - consume 整个页面生命周期只放行一次 —— 参数与标记读后清除，来路用闩锁
//     兜底，StrictMode 双渲染、二次导航都不能重播；
//   - 单会话只播一次：播完（或跳过）写 played，刷新不回来；
//   - 存储不可用时保守降级：consume 不触发，played 视为已播（宁可不播）。
//
// consume 有进程内闩锁，所以每个用例用 ?t=N 加载全新模块实例，互不串场。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createTestServer } from './helpers/vite.ts'

type Welcome = typeof import('../src/lib/welcome.ts')

let server: Awaited<ReturnType<typeof createTestServer>>
let instance = 0

before(async () => {
  server = await createTestServer({ root: fileURLToPath(new URL('..', import.meta.url)) })
})

after(async () => {
  await server?.close()
})

async function freshWelcome(): Promise<Welcome> {
  instance += 1
  return await server.ssrLoadModule(`/src/lib/welcome.ts?t=${instance}`)
}

/** 每个用例一个干净的 sessionStorage；Node 的 web storage 是全局单例。 */
function installSessionStorage(): Map<string, string> {
  const store = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  return store
}

function removeSessionStorage(): void {
  delete (globalThis as Record<string, unknown>).sessionStorage
}

function setReferrer(url: string): () => void {
  const original = globalThis.document
  ;(globalThis as Record<string, unknown>).document = { referrer: url }
  return () => {
    ;(globalThis as Record<string, unknown>).document = original
  }
}

test('the post-login ?welcome=1 redirect triggers once and cleans the URL', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  const originalWindow = globalThis.window
  const cleaned: string[] = []
  ;(globalThis as Record<string, unknown>).window = {
    location: { search: '?welcome=1&view=projects', pathname: '/g/', hash: '#top' },
    history: { replaceState: (_state: unknown, _title: string, url: string) => void cleaned.push(url) },
  }
  try {
    // 复现：外壳设 Referrer-Policy: no-referrer，来路为空；只有 URL 参数能
    // 说明「刚刚登录成功」。参数必须被清掉，否则刷新会再次触发。
    assert.equal(welcome.consumeWelcomeReturn(), true, 'the redirect param plays')
    assert.deepEqual(cleaned, ['/g/?view=projects#top'], 'other query params and the hash survive')
    assert.equal(welcome.consumeWelcomeReturn(), false, 'a second read cannot replay')
  } finally {
    ;(globalThis as Record<string, unknown>).window = originalWindow
    removeSessionStorage()
  }
})

test('a marked login return consumes exactly once', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  try {
    welcome.markWelcomeReturn()
    assert.equal(welcome.consumeWelcomeReturn(), true, 'the first read plays')
    assert.equal(welcome.consumeWelcomeReturn(), false, 'the latch keeps a second read from replaying')
  } finally {
    removeSessionStorage()
  }
})

test('a fresh session without a signal or a /login referrer does not play', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  try {
    // document.referrer 在 Node 里不存在 → 来路判定保守返回 false。
    assert.equal(welcome.consumeWelcomeReturn(), false)
  } finally {
    removeSessionStorage()
  }
})

test('a /login referrer triggers once', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  const restore = setReferrer('https://console.example/login?next=%2F')
  try {
    assert.equal(welcome.consumeWelcomeReturn(), true, 'came straight from the login page')
    assert.equal(welcome.consumeWelcomeReturn(), false, 'the referrer cannot retrigger on a second read')
  } finally {
    restore()
    removeSessionStorage()
  }
})

test('the explicit mark outranks a non-login referrer, and both are one-shot together', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  const restore = setReferrer('https://console.example/p/x/')
  try {
    welcome.markWelcomeReturn()
    assert.equal(welcome.consumeWelcomeReturn(), true, 'the mark plays')
    assert.equal(welcome.consumeWelcomeReturn(), false, 'neither signal survives the latch')
  } finally {
    restore()
    removeSessionStorage()
  }
})

test('the played flag stops a replay for the whole session', async () => {
  const welcome = await freshWelcome()
  installSessionStorage()
  try {
    assert.equal(welcome.welcomePlayed(), false)
    welcome.markWelcomePlayed()
    assert.equal(welcome.welcomePlayed(), true)
  } finally {
    removeSessionStorage()
  }
})

test('without storage the gate fails closed: no trigger, treated as played', async () => {
  const welcome = await freshWelcome()
  removeSessionStorage()
  assert.equal(welcome.consumeWelcomeReturn(), false, 'storage failure must not invent a trigger')
  assert.equal(welcome.welcomePlayed(), true, 'storage failure must not play into a broken session')
})
