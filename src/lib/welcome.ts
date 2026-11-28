// 登录转场的触发与节流（UI 规范 §11.3 的唯一动效例外）。
//
// 登录是控制台的会话边界，不是一次页面内导航，所以触发信号有两条：
// 1. 显式标记 —— SPA 在跳去 /login 前写入的 sessionStorage 标记（401 过期路径）；
// 2. 来路 —— 直接访问 /login 登录成功后由外壳回跳，document.referrer 指向它。
//
// 每个浏览器会话只播一次：跳过与播完都写 played 标记，刷新与二次导航不再播。

const RETURN_KEY = 'zrcin:welcome-return'
const PLAYED_KEY = 'zrcin:welcome-played'

/** SPA 跳去 /login 前调用：登录成功回来后播一次转场。 */
export function markWelcomeReturn(): void {
  try {
    sessionStorage.setItem(RETURN_KEY, '1')
  } catch {
    // 存储不可用（隐私模式等）只影响转场，不影响登录本身
  }
}

/**
 * 读取触发信号，整个页面生命周期只放行一次：显式标记读后即清除；来路信号
 * （referrer）无法清除，所以用进程内闩锁兜底 —— 无论信号来自哪条，二次调用
 * 都返回 false（StrictMode 双渲染、二次导航都不能重播）。
 */
let consumed = false
export function consumeWelcomeReturn(): boolean {
  if (consumed) return false
  consumed = true
  try {
    if (sessionStorage.getItem(RETURN_KEY) === '1') {
      sessionStorage.removeItem(RETURN_KEY)
      return true
    }
  } catch {
    return false
  }
  try {
    return new URL(document.referrer).pathname === '/login'
  } catch {
    return false
  }
}

export function welcomePlayed(): boolean {
  try {
    return sessionStorage.getItem(PLAYED_KEY) === '1'
  } catch {
    return true
  }
}

export function markWelcomePlayed(): void {
  try {
    sessionStorage.setItem(PLAYED_KEY, '1')
  } catch {
    // 同上：不播只是少了过渡，登录与页面照常
  }
}
