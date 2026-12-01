import { OperatorAlerts } from '@/components/OperatorAlerts'
import { WelcomeTransition } from '@/components/WelcomeTransition'
import { lazy, Suspense, useEffect } from 'react'
import { Skeleton, SkeletonList } from '@cyber/ui'
import { cn } from '@cyber/theme'
import { api, gotoProject, projectIDFromPath } from '@/lib/api'
import { readRailCollapsed } from '@/lib/rail-state'
import { equalIgnoring } from '@/lib/equal'
import { useConsoleLocation, useLoad, usePoll, type AsyncState } from '@/lib/hooks'
import { pageTitle } from '@/lib/page-title'
import { pageBodyPad, pageGutter } from '@/components/Page'
import type { BoardResponse, ProjectInfo } from '@/lib/types'

// The two shells are split: opening the instance page must not download the
// graph view (and its xterm terminal), and vice versa.
const GlobalShell = lazy(() => import('@/views/GlobalShell').then((m) => ({ default: m.GlobalShell })))
const GraphView = lazy(() => import('@/views/GraphView').then((m) => ({ default: m.GraphView })))

// The tab starts as the <title> written in index.html. Whoever names the tab
// first owns it; the project shell only claims an unnamed one, so the title a
// view refines ("项目 · 当前面板") is not demoted when the project list arrives.
const BOOT_TITLE = document.title

/**
 * First paint while a shell chunk downloads: the frame the console is about to
 * have (216/228px rail, 52px top bar, content), mirroring <ConsoleRail> and
 * reusing <Page>'s pageGutter so nothing jumps when it swaps in. The rhythm
 * matches <Page> exactly — eyebrow, title, subtitle, actions.
 */
function Boot() {
  // The rail's persisted width decides the frame's rail width: a collapsed
  // operator must not watch the strip widen and fold back on every load.
  const railCollapsed = readRailCollapsed()
  return (
    <div className="flex h-full w-full flex-col overflow-hidden lg:flex-row" aria-busy="true" aria-label="正在加载控制台">
      <span className="sr-only" role="status">正在加载控制台…</span>
      <div className={cn('zrcin-rail flex h-[52px] shrink-0 items-center border-b border-hairline lg:hidden', pageGutter)}><Skeleton className="h-6 w-24" /></div>
      {railCollapsed ? (
        <aside className="zrcin-rail hidden w-16 shrink-0 flex-col items-center gap-2 border-r border-hairline px-2 pt-6 lg:flex">
          <Skeleton className="h-8 w-8" />
          <div className="flex w-full flex-col items-center gap-2 pt-3">
            {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-6 w-6" />)}
          </div>
        </aside>
      ) : (
        <aside className="zrcin-rail hidden w-[216px] shrink-0 flex-col border-r border-hairline lg:flex xl:w-[228px]">
          <div className="flex shrink-0 items-center px-5 pb-4 pt-6">
            <Skeleton className="h-6 w-28" />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden p-3">
            <SkeletonList count={6} />
          </div>
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Same geometry as <Page>'s header row: items-center, same py and row
            gap, so the real header lands exactly where the skeleton stood. */}
        <div className={`zrcin-page-header flex shrink-0 items-center gap-x-6 gap-y-1.5 border-b border-hairline py-2.5 sm:py-3 3xl:py-3.5 ${pageGutter}`}>
          <div className="space-y-2">
            <Skeleton className="h-2.5 w-24" />
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3 w-48 sm:w-72" />
          </div>
          <Skeleton className="ml-auto h-8 w-24 shrink-0" />
        </div>
        <div className={`min-h-0 flex-1 overflow-hidden ${pageBodyPad} ${pageGutter}`}>
          <div className="space-y-4">
            <Skeleton className="h-24 rounded-xl" />
            <SkeletonList count={5} />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  // The URL is the route: /p/<id>/ is one engagement, /g/ is the instance.
  // Reading it through useConsoleLocation (not a plain projectID() call) keeps
  // the shell mounted across gotoProject's same-document navigation: the push
  // re-renders App, swaps ProjectApp for the new id and never reloads the page.
  const pid = projectIDFromPath(useConsoleLocation().pathname)
  return (
    <>
      {/* 登录成功后的首次进入：唯一允许的一次性动效（UI 规范 §11.3 例外条款）。
          遮罩盖在 shell 之上，shell 照常挂载，交棒与跳过都落到已就绪的页面。 */}
      <WelcomeTransition />
      <Suspense fallback={<Boot />}>{pid ? <ProjectApp key={pid} pid={pid} /> : <GlobalShell />}</Suspense>
    </>
  )
}

/**
 * The board carries `generated_at`, the server's timestamp for that response; it
 * changes on every poll. Comparing it made every five-second response look like
 * new content, so the console reconciled the whole tree while nothing had
 * happened. Content identity excludes it, which also keeps the displayed
 * snapshot time honest: it stays the time of the data the operator sees.
 */
function sameBoardContent(a: BoardResponse, b: BoardResponse): boolean {
  return equalIgnoring(a, b, 'generated_at')
}

/**
 * Instance-wide state lives here and survives a project switch: the project
 * list is the same for every pid, and keeping it loaded means the header's
 * project name never blanks out between two switches.
 */
function ProjectApp({ pid }: { pid: string }) {
  const projects = useLoad(api.projects, [])
  // Keyed by pid: a project switch remounts the project-scoped shell with its
  // polls (board, operator inbox, panels) so every request targets the new
  // /p/<id>/ namespace. The GraphView chunk is already downloaded by then, so
  // the swap is one React commit — no reload, no Boot skeleton, no white flash.
  return <ProjectScope key={pid} pid={pid} projects={projects} />
}

/**
 * One engagement's shell. Mounts fresh per pid, so its polls and effects never
 * mix two projects' data: a poll whose URL comes from pbase() is only safe
 * inside a component whose lifetime is one project.
 */
function ProjectScope({ pid, projects }: {
  pid: string
  projects: AsyncState<ProjectInfo[]>
}) {
  const board = usePoll(api.board, 5000, [], sameBoardContent)

  // A stale/unknown project id falls back to the first project (or the instance
  // view when there is none).
  useEffect(() => {
    if (!projects.data) return
    if (projects.data.some((p) => p.id === pid)) return
    const first = projects.data[0]
    if (first) gotoProject(first.id)
    else window.location.assign('/g/')
  }, [pid, projects.data])

  // Name the engagement in the tab once the project list is in. GraphView adds
  // the open panel on top of this; the base title only fills an unnamed tab
  // (see BOOT_TITLE), so a refresh cannot overwrite that refined title.
  useEffect(() => {
    if (!projects.data || document.title !== BOOT_TITLE) return
    const current = projects.data.find((p) => p.id === pid)
    if (current) document.title = pageTitle([current.name])
  }, [pid, projects.data])

  return (
    <>
    <OperatorAlerts key={pid} projectID={pid} />
    <GraphView
      current={pid}
      projects={projects.data ?? []}
      board={board.data}
      boardState={{ updatedAt: board.updatedAt, error: board.error, loading: board.loading }}
      boardAsync={board}
      loadError={projects.error || board.error}
      onRefresh={() => {
        projects.reload()
        board.reload()
      }}
    />
    </>
  )
}
