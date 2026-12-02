import { useState, type FormEvent } from 'react'
import { Blocks, ChevronRight, FileText, Trash2, TriangleAlert, Upload } from 'lucide-react'
import {
  Badge,
  Button,
  Callout,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Input,
  SkeletonList,
  Spinner,
  Textarea,
  useConfirm,
} from '@cyber/ui'
import { Page, Panel } from '@/components/Page'
import { SkillDetailDialog } from '@/components/SkillDetailDialog'
import { api, ApiError } from '@/lib/api'
import { useLoad } from '@/lib/hooks'
import type { SkillDeleteBlocked, SkillEntry, SkillSource, SkillUsage } from '@/lib/types'

// 五个来源固定顺序：外壳自带、操作员和两个上传目录在实例/项目数据里，
// 引擎内置随 scan 编译进去。分组顺序就是这五级，未知来源排在最后。
const SOURCE_ORDER: SkillSource[] = ['embedded', 'operator', 'uploaded', 'project', 'builtin']

const SOURCE_LABEL: Record<SkillSource, string> = {
  embedded: '平台内嵌',
  operator: '操作员（--skills）',
  uploaded: '实例上传',
  project: '项目上传',
  builtin: '引擎内置',
}

/** 组说明：内嵌与内置不是一回事——一个在实例磁盘上，一个编译在引擎里。 */
const SOURCE_HINT: Record<SkillSource, string> = {
  embedded: '外壳随二进制自带，启动时写入实例技能目录；升级实例随之更新。',
  operator: '实例启动参数 --skills 指定的技能文件，每个 run 都注入。',
  uploaded: '上传到实例技能目录，节点在系统提示词里自行发现。',
  project: '上传到项目 case 目录，随本项目每次派发注入。',
  builtin: '编译进引擎 bundle 的技能（cyber、audit-* 等），随节点上报；实例磁盘上没有文件。',
}

const SOURCE_VARIANT: Record<SkillSource, 'muted' | 'outline' | 'info' | 'primary' | 'success'> = {
  embedded: 'muted',
  operator: 'info',
  uploaded: 'primary',
  project: 'outline',
  builtin: 'success',
}

const USAGE_LABEL: Record<SkillUsage, string> = {
  preloaded: '随 run 预载',
  'on-demand': '模型按需读取',
  slash: '会话内 /skill: 展开',
}

const USAGE_VARIANT: Record<SkillUsage, 'success' | 'info' | 'outline'> = {
  preloaded: 'success',
  'on-demand': 'info',
  slash: 'outline',
}

/** One row's delete refusal: 409 names the running intents still holding it. */
interface Blocked {
  name: string
  error: string
  intents: string[]
}

function usageOf(skill: { usage?: SkillUsage }): SkillUsage | undefined {
  return skill.usage && skill.usage in USAGE_LABEL ? skill.usage : undefined
}

function sourceOf(skill: { source?: SkillSource }): SkillSource {
  return skill.source && skill.source in SOURCE_LABEL ? skill.source : 'embedded'
}

/** 技能库：按来源分组的条目、每个节点的可用性、解析问题与显式上传/删除；
 *  行可点开看 SKILL.md 原文。 */
export function Skills() {
  const confirm = useConfirm()
  const list = useLoad(api.skills, [])
  const [deleting, setDeleting] = useState('')
  const [viewing, setViewing] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [blocked, setBlocked] = useState<Blocked | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)

  const skills = list.data?.skills ?? []
  const groups = SOURCE_ORDER
    .map(source => ({ source, rows: skills.filter(skill => sourceOf(skill) === source) }))
    .filter(group => group.rows.length > 0)

  async function remove(skill: SkillEntry) {
    if (deleting) return
    if (!await confirm({
      title: `删除技能「${skill.name}」？`,
      description: '从它所在的技能目录移除。被运行中的 run 引用的技能不能删除，引擎会列出还在运行的方向。',
      confirmLabel: '删除',
      destructive: true,
    })) return
    setDeleting(skill.name)
    setError(''); setNotice(''); setBlocked(null)
    try {
      await api.deleteSkill(skill.name)
      list.reload()
      setNotice(`已删除「${skill.name}」。`)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const body = e.body as SkillDeleteBlocked | undefined
        setBlocked({
          name: skill.name,
          error: body?.error?.trim() || e.message,
          intents: body?.intents ?? [],
        })
      } else {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      setDeleting('')
    }
  }

  return (
    <Page
      title="技能"
      subtitle={list.data ? `${skills.length} 个技能` : undefined}
      actions={(
        <Button size="sm" data-testid="skill-upload-open" onClick={() => setUploadOpen(true)}>
          <Upload className="h-3.5 w-3.5" />上传技能
        </Button>
      )}
    >
      <div className="space-y-4">
        {list.error && (
          <div role="alert">
            <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-0 zrcin-break">读取技能失败：{list.error}</span>
                <Button size="xs" variant="outline" disabled={list.loading} onClick={list.reload}>重试</Button>
              </div>
            </Callout>
          </div>
        )}
        {error && (
          <div role="alert">
            <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
              <span className="zrcin-break">{error}</span>
            </Callout>
          </div>
        )}
        {notice && (
          <div role="status">
            <Callout tone="success"><span className="zrcin-break">{notice}</span></Callout>
          </div>
        )}
        {blocked && (
          <div role="alert">
            <Callout tone="warning" icon={<TriangleAlert className="h-4 w-4" />}>
              <div className="space-y-1">
                <div className="zrcin-break">「{blocked.name}」还在被运行中的方向引用：{blocked.error}</div>
                {blocked.intents.length > 0 && (
                  <ul role="list" className="space-y-0.5 text-[12px] leading-5">
                    {blocked.intents.map(intent => (
                      <li key={intent} className="zrcin-break font-mono">{intent}</li>
                    ))}
                  </ul>
                )}
                <div className="text-[11px] leading-4 text-ink-3">等这些 run 结束后再删除。</div>
              </div>
            </Callout>
          </div>
        )}

        {list.loading && !list.data ? (
          <Panel bodyClassName="p-4" aria-busy="true"><SkeletonList count={5} /></Panel>
        ) : !list.loading && !list.error && skills.length === 0 ? (
          <Panel bodyClassName="p-0">
            <EmptyState
              icon={Blocks}
              title="还没有技能"
              description="内嵌与引擎内置的技能随节点上报；上传的技能放在实例技能目录，随 run 提供给模型。"
              action={<Button size="sm" variant="outline" onClick={() => setUploadOpen(true)}>上传技能</Button>}
            />
          </Panel>
        ) : null}

        {groups.map(({ source, rows }) => (
          <Panel
            key={source}
            title={SOURCE_LABEL[source]}
            extra={(
              <span className="flex items-center gap-2">
                <Badge size="sm" variant={SOURCE_VARIANT[source]}>{rows.length}</Badge>
              </span>
            )}
            bodyClassName="p-0"
            data-testid={`skill-group-${source}`}
          >
            <p className="border-b border-hairline px-3 py-2 text-[11px] leading-4 text-ink-3">{SOURCE_HINT[source]}</p>
            <ul role="list" className="divide-y divide-hairline" aria-label={`${SOURCE_LABEL[source]}技能`}>
              {rows.map(skill => {
                const usage = usageOf(skill)
                const nodes = skill.nodes ?? []
                const diagnostics = skill.diagnostics ?? []
                return (
                  <li key={`${source}:${skill.name}`} className="px-3 py-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-start gap-2.5 rounded-md text-left hover:bg-muted"
                        onClick={() => setViewing(skill.name)}
                        aria-label={`查看技能 ${skill.name}`}
                      >
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                        <span className="min-w-0 flex-1 space-y-1">
                          <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="truncate text-[13px] font-medium leading-5 text-ink underline-offset-2 group-hover:underline">{skill.name}</span>
                            {usage && <Badge size="sm" variant={USAGE_VARIANT[usage]}>{USAGE_LABEL[usage]}</Badge>}
                          </span>
                          {skill.description && (
                            <span className="zrcin-break block text-[12px] leading-5 text-ink-2">{skill.description}</span>
                          )}
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-4 text-ink-3">
                            {nodes.length > 0
                              ? nodes.map(node => <Badge key={node} size="sm" variant="outline">{node}</Badge>)
                              : <span>未在运行节点上发现</span>}
                            {skill.location && (
                              <span className="zrcin-break font-mono">{skill.location}</span>
                            )}
                          </span>
                        </span>
                        <ChevronRight className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                      </button>
                      {diagnostics.length > 0 && (
                        <div role="alert" className="w-full">
                          <Callout tone="warning" icon={<TriangleAlert className="h-4 w-4" />}>
                            <span className="space-y-0.5">
                              <span className="block font-medium">解析问题</span>
                              {diagnostics.map((line, index) => (
                                <span key={index} className="zrcin-break block text-[12px] leading-5">{line}</span>
                              ))}
                            </span>
                          </Callout>
                        </div>
                      )}
                      {skill.deletable && (
                        <Button
                          size="xs"
                          variant="ghost"
                          className="shrink-0 text-ink-2 hover:text-destructive"
                          disabled={deleting !== ''}
                          onClick={() => void remove(skill)}
                          aria-label={`删除技能 ${skill.name}`}
                        >
                          {deleting === skill.name
                            ? <Spinner size="sm" className="h-3.5 w-3.5" />
                            : <Trash2 className="h-3.5 w-3.5" />}
                          删除
                        </Button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        ))}
      </div>

      {viewing && <SkillDetailDialog name={viewing} onClose={() => setViewing('')} />}

      {uploadOpen && (
        <UploadSkillDialog
          onClose={() => setUploadOpen(false)}
          onUploaded={(result) => {
            setUploadOpen(false)
            setError(''); setBlocked(null)
            setNotice(`已上传「${result.name}」${result.location ? `（${result.location}）` : ''}。`)
            list.reload()
          }}
        />
      )}
    </Page>
  )
}


/** 上传技能：名称 + Markdown 正文。400 的后端 error 原样显示在弹层里。 */
function UploadSkillDialog({ onClose, onUploaded }: {
  onClose: () => void
  onUploaded: (result: { name: string; location?: string }) => void
}) {
  const [name, setName] = useState('')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await api.uploadSkill({ name: name.trim(), content })
      onUploaded(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
      <DialogContent
        className="max-h-[90dvh] max-w-[calc(100%_-_2rem)] overflow-y-auto overscroll-contain rounded-xl sm:max-w-xl"
        closeLabel="关闭"
        aria-busy={busy}
        onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle>上传技能</DialogTitle>
          <DialogDescription>
            正文按 Markdown 解析。名称限小写字母、数字和连字符；内置同名或引擎解析失败会被拒绝，错误原因原样显示。
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="space-y-3">
          <Field label="名称" hint="小写字母、数字和连字符，例如 http-recon">
            <Input
              value={name}
              onChange={e => { setName(e.target.value); setError('') }}
              placeholder="http-recon"
              className="font-mono text-[12px]"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              aria-label="技能名称"
            />
          </Field>
          <Field label="内容（Markdown）">
            <Textarea
              value={content}
              onChange={e => { setContent(e.target.value); setError('') }}
              rows={14}
              className="zrcin-break font-mono text-[12px] leading-5"
              spellCheck={false}
              autoComplete="off"
              disabled={busy}
              aria-label="技能内容"
            />
          </Field>
          {error && (
            <div role="alert">
              <Callout tone="destructive" icon={<TriangleAlert className="h-4 w-4" />}>
                <span className="zrcin-break">{error}</span>
              </Callout>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={busy}>取消</Button>
            <Button type="submit" size="sm" disabled={busy || !name.trim() || !content.trim()} aria-busy={busy} data-testid="skill-upload-submit">
              {busy ? <Spinner size="sm" className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
              {busy ? '上传中…' : '上传'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
