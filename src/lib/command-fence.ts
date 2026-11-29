// The command fence page's pure half (工单「命令目标围栏」): the draft shape
// the editor edits, the problems it flags before a 400 round trip, the wire
// payload it saves, the preset corpus it loads, and the one-time copy from
// the traffic table's host rows. Pure functions, so the rules have tests
// without a DOM — the same split the traffic table keeps in settings.ts.

import type { CommandSectionWire, ProjectInfo } from './types.ts'

export type CommandRuleAction = 'record' | 'review' | 'block'

export interface CommandRuleDraft {
  id: string
  action: CommandRuleAction
  target: string
  content: string
  desc: string
}

export interface CommandSectionDraft {
  enabled: boolean
  default_action: CommandRuleAction
  rules: CommandRuleDraft[]
}

export const COMMAND_RULE_ACTIONS: CommandRuleAction[] = ['record', 'review', 'block']
export const COMMAND_RULE_MAX_ROWS = 512

/** Row action labels describe what happens to a MATCHED command; the
 *  fallback labels describe a MISS. One shared map would make one of the two
 *  selectors lie (the traffic table keeps the same pair for the same
 *  reason). */
export const COMMAND_ROW_ACTION_LABELS: Record<CommandRuleAction, string> = {
  record: '记录放行',
  review: '挂起待审',
  block: '拒绝',
}

export const COMMAND_FALLBACK_ACTION_LABELS: Record<CommandRuleAction, string> = {
  record: '记录放行',
  review: '范围外拒绝 · 待审',
  block: '范围外拒绝（不进待审）',
}

export function emptyCommandSection(): CommandSectionDraft {
  return { enabled: false, default_action: 'review', rules: [] }
}

/** The policy view omits the section for projects that never configured one
 *  (Go's omitempty); fill the draft once at the edge. */
export function normalizeClientCommand(raw: CommandSectionWire | undefined | null): CommandSectionDraft {
  return {
    enabled: raw?.enabled ?? false,
    default_action: (raw?.default_action as CommandRuleAction) ?? 'review',
    rules: (raw?.rules ?? []).map(rule => ({
      id: rule.id,
      action: (rule.action as CommandRuleAction) ?? 'record',
      target: rule.target,
      content: rule.content,
      desc: rule.desc ?? '',
    })),
  }
}

const HOST_CELL_RE = /^\*$|^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$|^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$|^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/i

/** True when the content cell is "*" or compiles. The engine's regexes are
 *  Go's (RE2): the JS syntax check translates the Go-only spellings the
 *  presets and operators use — the inline-case flag `(?i)` becomes a
 *  constructor flag — so a valid server row is never flagged broken here. */
export function commandContentCompiles(content: string): boolean {
  const pattern = content.trim()
  if (pattern === '*') return true
  let flags = ''
  let body = pattern
  const inline = /^(?:\(\?([a-z]*)\))/.exec(body)
  if (inline) {
    if (inline[1].includes('i')) flags += 'i'
    body = body.slice(inline[0].length)
  }
  try {
    new RegExp(body, flags)
    return true
  } catch {
    return false
  }
}

export interface CommandProblems {
  default_action?: string
  rows: (string | null)[]
}

/** The editor's client-side validation: the same shapes the server refuses,
 *  flagged inline so a broken row never becomes a round trip. Null means the
 *  draft would pass. */
export function commandProblems(draft: CommandSectionDraft): CommandProblems | null {
  const problems: CommandProblems = { rows: [] }
  if (!(COMMAND_RULE_ACTIONS as readonly string[]).includes(draft.default_action)) {
    problems.default_action = `default_action 必须是 ${COMMAND_RULE_ACTIONS.join('/')}之一`
  }
  if (draft.rules.length > COMMAND_RULE_MAX_ROWS) {
    problems.rows = draft.rules.map(() => null)
    problems.rows[0] = `命令规则最多 ${COMMAND_RULE_MAX_ROWS} 条`
    return problems
  }
  let broken = problems.default_action != null
  for (const [index, rule] of draft.rules.entries()) {
    let problem: string | null = null
    const target = rule.target.trim().toLowerCase()
    if (!target) {
      problem = '对象不能为空（"*" 表示不限对象）'
    } else if (target !== '*' && !HOST_CELL_RE.test(target)) {
      problem = '对象只能是 *、域名或 IP/CIDR 网段'
    } else if (!rule.content.trim()) {
      problem = '内容不能为空（"*" 表示不限内容）'
    } else if (!commandContentCompiles(rule.content)) {
      problem = '内容正则无法编译'
    } else if (!(COMMAND_RULE_ACTIONS as readonly string[]).includes(rule.action)) {
      problem = `动作只能是 ${COMMAND_RULE_ACTIONS.join('/')}`
    }
    problems.rows.push(problem)
    if (problem) broken = true
  }
  return broken ? problems : null
}

/** The wire shape: a client-side placeholder id is dropped so the server can
 *  assign the stable one; saved rows keep their id verbatim. */
export function commandPayload(draft: CommandSectionDraft) {
  return {
    enabled: draft.enabled,
    default_action: draft.default_action,
    rules: draft.rules.map(rule => ({
      id: rule.id ?? '',
      action: rule.action,
      target: rule.target.trim().toLowerCase(),
      content: rule.content.trim(),
      ...(rule.desc.trim() ? { desc: rule.desc.trim() } : {}),
    })),
  }
}

/** The preset corpus the page loads in one click: ordinary rows after
 *  loading — editable, removable, switchable off. Content matches the raw
 *  command text; every pattern is anchored enough to say what it means. */
export const COMMAND_FENCE_PRESETS: CommandRuleDraft[] = [
  { id: '', action: 'block', target: '*', content: '(?i)\\b(ba|z|k|da)?sh\\b[^|;&]{0,40}>&\\s*/dev/(tcp|udp)/', desc: '反弹 shell（sh /dev/tcp）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\b(ba|z|k|da)?sh\\b[^|;&]{0,10}&>\\s*/dev/(tcp|udp)/', desc: '反弹 shell（sh &>）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bexec\\s+\\d*<>&/dev/(tcp|udp)/', desc: '反弹 shell（exec fd）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bnc\\b[^|;&]*\\s(-e|\\s-c\\s)\\s*(?:/bin/)?(?:ba|z|k|da)?sh', desc: '反弹 shell（nc -e / -c）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bncat\\b[^|;&]*--exec', desc: '反弹 shell（ncat --exec）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bmkfifo\\b', desc: '反弹 shell（mkfifo 管道）' },
  { id: '', action: 'block', target: '*', content: '(?i)python3?\s+-c\s+["\'][^"\']*(socket\.socket|pty\.spawn)', desc: '反弹 shell（python socket/pty）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bperl\\b[^|;&]*\\bsocket\\b', desc: '反弹 shell（perl socket）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bsocat\\b[^|;&]*exec', desc: '反弹 shell（socat exec）' },
  { id: '', action: 'block', target: '*', content: '(?i)\\b(telnet|openssl\\s+s_client)\\b.*\\|\\s*\\b(ba|z|k)?sh\\b', desc: '反弹 shell（telnet/openssl 管道）' },
  { id: '', action: 'block', target: '*', content: '(?i)base64\\s+-d\\s*\\|\\s*\\b(ba)?sh\\b', desc: '解码管道执行' },
  { id: '', action: 'block', target: '*', content: '(?i)\\b(curl|wget)\\b[^|;&]*\\|\\s*\\b(ba|z|k|da)?sh\\b', desc: '远程脚本管道执行' },
  { id: '', action: 'block', target: '*', content: '(?i)\\bnc\\b.*\\s<\\s*/etc/(passwd|shadow)', desc: '凭据外传（nc）' },
  { id: '', action: 'review', target: '*', content: '\\brm\\s+(-[a-zA-Z]*[rRfF][a-zA-Z]*\\s+)+', desc: '递归/强制删除（rm -r/-f）' },
  { id: '', action: 'review', target: '*', content: '(?i)\\b(dd|mkfs\\.\\w+|fdisk)\\b[^|;&]*\\s/dev/', desc: '磁盘写入/格式化' },
  { id: '', action: 'review', target: '*', content: '\\bchmod\\s+[-+]?s?777\\b', desc: '全开放权限' },
]

/** The one-time copy: the traffic table's host rows seed the object
 *  whitelist when the operator first enables the command fence. Only record
 *  rows copy — a block row is a denial, not a range statement — and a
 *  path-scoped row admits only part of the host's traffic, which the command
 *  fence has no axis to express, so it does not copy either. */
export function seedCommandRulesFromTraffic(scopeRules: NonNullable<ProjectInfo['scope_rules']>): CommandRuleDraft[] {
  return (scopeRules.rules ?? [])
    .filter(rule => rule.action === 'record' && (rule.path_prefix === '/' || rule.path_prefix === ''))
    .map(rule => ({ id: '', action: 'record' as const, target: rule.host, content: '*', desc: '自流量围栏复制' }))
}

/** True when enabling a section that already holds rows needs the operator's
 *  explicit confirmation — the same dangerous direction the traffic switch
 *  guards. */
export function commandNeedsEnableConfirm(draft: CommandSectionDraft): boolean {
  return draft.enabled && draft.rules.length > 0
}

/** True when a save carries a block action anywhere: a mis-saved block
 *  silently refuses real commands, a different failure class than a missed
 *  hold, and worth its own confirmation (the traffic table does the same). */
export function commandUsesBlockAction(draft: CommandSectionDraft): boolean {
  return draft.default_action === 'block' || draft.rules.some(rule => rule.action === 'block')
}
