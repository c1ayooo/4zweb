// The in-project 策略 page (PolicyPanel): the fence badge and the rule editor
// the operator reads a project's whitelist from. The panel is mounted by the
// graph view, which is the only place that knows the project row.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url)), 'utf8')

test('the policy view waits for the project row instead of asserting it', () => {
  // GraphView finds the project in the projects list, and the shell passes an
  // empty list until it has loaded: a deep link to ?view=policy, or a refresh
  // on it, renders once before the row exists. `project!` handed PolicyPanel an
  // undefined project on that first render and the whole page went blank
  // (TypeError: Cannot read properties of undefined (reading 'id'), thrown at
  // api.projectPolicy(project.id); 2026-11-29, console build 4123f58).
  const view = read('views/GraphView.tsx')
  assert.doesNotMatch(view, /<PolicyPanel project=\{project!\}/)
  assert.match(view, /\bproject \? <PolicyPanel project=\{project\} \/> : <Skeleton/)
})

test('the policy nav reaches the panel under its own view id', () => {
  const view = read('views/GraphView.tsx')
  assert.match(view, /\{ id: 'policy', label: '策略', icon: SlidersHorizontal \}/)
  assert.match(view, /view === 'policy'/)
})

test('the policy page renders its own Page and keeps cards flat', () => {
  // GraphView clips its panel container with overflow-hidden; the one view
  // that skipped <Page> had no header, no gutter and no scroll, so the audit
  // list and rules below the fold were unreachable (2026-11-29 review).
  const view = read('views/PolicyPanel.tsx')
  assert.match(view, /<Page title="策略"/)
  // The rule editor is already a card; wrapping it in another Panel gives a
  // double border and a double title — the "card inside card" the Page
  // contract forbids (src/components/Page.tsx, Panel comment).
  assert.doesNotMatch(view, /<Panel title="范围与拦截">/)
  assert.match(view, /<ScopeRulesCard/)
})
