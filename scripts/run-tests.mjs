#!/usr/bin/env node
// The test gate: one `node --test` process per file, then an accounting pass
// that turns a partially-run suite red.
//
// Why not a single `node --test tests/*.test.ts`: under a busy machine the
// runner's --test-force-exit ate whole files (a file whose tests register
// after a top-level await could be force-exited before it reported anything,
// and 0 executed tests still reads as a pass), while without the flag the same
// suite never exited, because a few files kept handles open. Both halves are
// fixed at the root — the handle leaks are closed in their files — and this
// wrapper makes the remaining failure modes visible instead of silent:
//
//   - a file that hangs its own run hits a per-file timeout and is named;
//   - a file that exits without running its tests is red (tests >= 1);
//   - a file that never produced a result at all cannot pass the gate;
//   - any failure or cancelled test anywhere fails the run.
//
// Every test file is therefore accounted for on every run, a new file is
// picked up by the glob automatically, and nothing here needs maintaining when
// tests are added. `--test-force-exit` is gone on purpose: a natural exit is
// the proof that the suite cleaned up after itself.
//
// TEST_CONCURRENCY (default 8) bounds the pool; TEST_TIMEOUT_MS (default
// 120_000) bounds one file; TEST_VERBOSE=1 prints per-file lines as they
// finish instead of only the summary and the failures.
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const root = process.cwd()
const files = readdirSync(join(root, 'tests'))
  .filter((f) => f.endsWith('.test.ts'))
  .sort()
if (files.length === 0) {
  console.error('run-tests: no tests/*.test.ts found')
  process.exit(2)
}

const concurrency = Math.max(1, Math.min(Number(process.env.TEST_CONCURRENCY) || 8, files.length))
const perFileBudget = Number(process.env.TEST_TIMEOUT_MS) || 120_000
const verbose = process.env.TEST_VERBOSE === '1'

const count = (output, key) => {
  const m = output.match(new RegExp(`^# ${key} (\\d+)`, 'm'))
  return m ? Number(m[1]) : undefined
}

// A file that registers no tests is not silent: the runner emits one synthetic
// point named after the file itself, and the summary then reads "1 test". That
// phantom would defeat a naive `tests >= 1` check, so the real count is the
// number of TAP points whose name is not the file's own path.
const realTests = (output, file) =>
  output
    .split('\n')
    .filter((line) => /^(not )?ok \d+ - /.test(line))
    .filter((line) => {
      const name = line.replace(/^(not )?ok \d+ - /, '').trim().replace(/\\/g, '/')
      return name !== `tests/${file}`
    })
    .length

function runOne(file) {
  return new Promise((resolve) => {
    // The reporter is pinned to TAP because the accounting below reads the TAP
    // summary and `ok N -` points. Node ≥24 defaults to the spec reporter even
    // on a pipe, which would read as "0 tests" and turn every file red; pinning
    // it here keeps the wrapper honest on any node.
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', join('tests', file)], { cwd: root })
    let stdout = ''
    const budget = setTimeout(() => {
      child.kill('SIGKILL')
      resolve({ file, timedOut: true, rc: null, stdout })
    }, perFileBudget)
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.on('close', (rc) => {
      clearTimeout(budget)
      resolve({
        file,
        timedOut: false,
        rc,
        tests: realTests(stdout, file),
        fail: count(stdout, 'fail') ?? 0,
        cancelled: count(stdout, 'cancelled') ?? 0,
        skipped: count(stdout, 'skipped') ?? 0,
        stdout,
      })
    })
  })
}

const started = Date.now()
const results = []
let next = 0
async function worker() {
  while (next < files.length) {
    const file = files[next++]
    const result = await runOne(file)
    results.push(result)
    const seconds = ((Date.now() - started) / 1000).toFixed(1)
    if (verbose || isBad(result)) {
      const mark = isBad(result) ? '✘' : '✔'
      console.error(`${mark} ${file} (${result.tests ?? '?'} tests) at ${seconds}s`)
      if (isBad(result) && !result.timedOut) {
        // The failing assertions are already on the child's stdout — show them
        // instead of leaving the reason buried in a passing wall of dots.
        process.stdout.write(result.stdout)
      }
    }
  }
}
function isBad(r) {
  return r.timedOut || r.rc !== 0 || (r.tests ?? 0) < 1 || r.fail > 0 || r.cancelled > 0
}

await Promise.all(Array.from({ length: concurrency }, worker))

const bad = results.filter(isBad)
const total = results.reduce((sum, r) => sum + (r.tests ?? 0), 0)
const seconds = ((Date.now() - started) / 1000).toFixed(1)
if (bad.length > 0) {
  console.error(`\nFAIL: ${bad.length} of ${files.length} test files did not run clean (total ${total} tests, ${seconds}s):`)
  for (const r of bad) {
    const why = r.timedOut
      ? `no exit within ${perFileBudget}ms — a handle is still open`
      : r.rc !== 0
        ? `exit code ${r.rc}`
        : (r.tests ?? 0) < 1
          ? 'ran 0 tests (the whole file was skipped?)'
          : `${r.fail} failed, ${r.cancelled} cancelled`
    console.error(`  ✘ ${r.file}: ${why}`)
  }
  process.exit(1)
}
const skipped = results.reduce((sum, r) => sum + r.skipped, 0)
console.log(`ok: ${files.length}/${files.length} files, ${total} tests, ${skipped} skipped, ${seconds}s`)
