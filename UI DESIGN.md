# UI DESIGN.md — 4zweb 控制台界面规范

> **本文档根据当前仓库反向整理**，于 2026-11-28 审计 `/home/c1ay/4zweb`（4zrcin 控制台前端）生成。它不是来自原始设计稿的官方规范；每条结论都标注仓库证据，标记含义见 §1.3。规则冲突时以仓库现状 + 本文标记为准，未经确认不得自行统一。

---

## 1. 文档目的、适用范围与维护方式

### 1.1 目的
为新增页面、新增组件与日常维护提供统一判断依据，供人类开发者与 AI 编程助手共同执行。规则来源于仓库证据（代码 + 注释中写明的设计契约），不引入外部设计稿。

### 1.2 适用范围
- 4zweb 仓库全部前端代码：`src/`（应用 + 视图）、`packages/ui`（`@cyber/ui` 组件库）、`packages/theme`（`@cyber/theme`）。
- 不适用于 4zrcin 外壳（Go）与 `web/dist` 构建产物。
- 上下文：本仓由 4zrcin 的 `web/` 经 subtree split 拆出（4zrcin commit `da64072`），产物内嵌外壳 bundle，`/api/version` 返回 `console_commit` 对齐版本。

### 1.3 结论标记
- **[已确认]** — 有清楚且稳定的仓库证据，可直接用于新增代码。
- **[合法变体]** — 差异由尺寸、密度、交互状态、主题或响应式场景导致，需说明适用条件。
- **[历史冲突]** — 同一语义存在多个互不兼容的实现，待确认后迁移；**不得在新增代码中复制任何一方**。
- **[待确认]** — 证据不足，不得据此写代码。

### 1.4 维护方式
- UI 需求出现例外时：说明原因与影响范围，同步更新本文对应章节与证据索引。
- 迁移完成一项历史冲突后：将对应条目改写为 [已确认] 并更新证据路径。
- 修订与本审计相同的流程：先提取证据（文件:行号），再改规则。

---

## 2. 本次审计范围

**已覆盖：**
- 主题与 Token：`packages/theme/src/tokens.ts`、`globals.css`、`tailwind-preset.ts`、`ThemeProvider.tsx`；`src/app.css`（全文）；`index.html` 首帧主题脚本。
- 组件库：`packages/ui/src/` 35 个组件清单与关键实现（button / badge / chip / status-indicator / empty-state / spinner / skeleton / confirm-dialog / callout / field），组件 README。
- 入口与骨架：`src/main.tsx`、`src/App.tsx`（Boot 骨架）、`src/components/Page.tsx`、`SideNav.tsx`、`TabBar.tsx`、`ConsoleRail.tsx`、`Brand.tsx`。
- 视图抽样精读：Overview、Projects、Settings、Fleet、Access、Runs、Messages、ProjectState、GraphView（部分）；其余 25 个视图仅做全局 grep 证据（状态、断点、无障碍用法统计）。
- 约定文档：`AGENTS.md`、`README.md`、`packages/*/README.md`。

**未覆盖（后续审计补充）：**
- `src/graph/`（画布渲染、模拟、命中检测）内部实现，仅覆盖其 CSS 容器契约与 canvas-theme 的颜色消费。
- 终端类组件（`NodeTerminal`、xterm 集成）细节。
- 34 个视图中约 25 个的逐页精读；`tests/` 的 UI 验证全貌。
- 真机移动端行为（仅有代码层面的 `pointer: coarse` / `safe-area` / dvh 证据）。

---

## 3. 产品界面特征与设计优先级

- **[已确认]** 产品是安全运营控制台（security operations console），暗色主题是产品门面，亮色主题是"打印日光"回退。证据：`src/app.css:17-20`（注释）、`index.html`（默认 dark）。
- **[已确认]** 信息密度优先：界面"做减法"，删掉标语、说明文字与次要标签；删完看不懂说明布局有问题，不靠加文字补救。证据：`AGENTS.md` §取向。
- **[已确认]** 60-30-10 色彩预算：60% 画布 `--background`、30% 容器/表面 + hairline、10% 品牌主色（CTA 与激活标记）。证据：`src/app.css:23-27`。
- **[已确认]** 动效预算为零（图区除外）：页面体、面板、行、卡、通知"原位即时出现"，无入场渐变/滑入。唯一例外是登录后首次进入的视差转场（见 §11.3），单会话一次、可跳过、reduced-motion 直切。证据：`src/app.css:587-606`（注释）。
- **[已确认]** 窗口永不滚动：全视口 shell，每个页面体自持滚动区域。证据：`src/app.css:309-317`、`Page.tsx:128-137`。
- **[已确认]** 当前界面语言为中文（`index.html` lang="zh-CN"；文案、确认框标签 `main.tsx:104`）。个别英文遗留见 §11.4。

---

## 4. 已确认的设计原则、非目标与禁止项

**原则（可直接执行）：**
1. 颜色只走 Token 工具类（`text-ink-*`、`bg-surface-*`、`text-primary` 等，经 `src/app.css` `@theme inline` 映射），不写死颜色类。证据：`AGENTS.md` §硬规则。
2. 文字层级由 ink + weight + size 构成，不靠单一灰色。证据：`src/app.css:34-36`。
3. 语义色（success/warning/caution/info/review/ai/stopped）只作判定结果，只以小面积 tint + 1px 边界出现，不做装饰。证据：`src/app.css:27-32`。
4. 层级来自亮度阶梯 + 1px hairline，静态层不堆叠阴影；阴影只给浮层。证据：`src/app.css:127-131`。
5. 新页面/组件先用 `@cyber/ui` 已有组件，不重造。证据：`AGENTS.md` §硬规则。
6. 键盘用户有唯一可见 ring（`:focus-visible` 全局规则），鼠标无。证据：`src/app.css:346-350`。
7. 动效只保留真实 in-flight 状态的反馈（进度条、spinner/pulse），一次性入场动画禁止。证据：`src/app.css:587-606`。

**非目标：**
- 不做多主题/品牌换肤系统（当前仅 dark/light 双主题，见 §10）。
- 不引入路由库、toast 库、CSS-in-JS（当前为自研 navigation + 内联 Callout + Tailwind 4，见 §7、§8）。

**禁止项（仓库注释明确写出的）：**
- 禁止给 Badge 增加 critical/high/low 等严重度变体（会与 destructive/caution 语义重复）；严重度色值统一在 `src/lib/` 的 tones/format 层。证据：`packages/ui/src/badge.tsx:34-37`。
- 禁止手写 `bg-primary/10 text-primary` 表达"软主色"——用 Button `variant="soft"` 或 `active` 属性。证据：`packages/ui/src/button.tsx:18-21,47-52`。
- 禁止用视口断点判断"图上浮层"的显隐——图区必须用容器查询（历史教训写在注释里）。证据：`src/app.css:815-818`。
- 禁止窗口级滚动链（`overscroll-behavior` 已全局锁死）。证据：`src/app.css:309-317`。

---

## 5. Token 体系：颜色、字体、间距、圆角、边框、阴影、层级

### 5.1 Token 唯一权威源
- **[已确认]** 活跃 Token 源是 `src/app.css` 的 `:root`（亮色）+ `.dark`（暗色）变量表，经 `@theme inline`（`src/app.css:194-281`）映射为 Tailwind v4 工具类。入口只 `import './app.css'`（`src/main.tsx:6`）。
- **[已确认]**（2026-11-28 清理后）旧 HSL shadcn 变量表 `packages/theme/src/globals.css` 与 Tailwind 3 预设 `tailwind-preset.ts` 已删除（两者本就无消费者）；`tokens.ts` 已裁剪为纯主题状态面（`Theme`/`ThemeContextValue`/`useTheme`），`getTokens/tokensToCSS/ThemeTokens` 不复存在，theme 包不再导出 `./globals.css` 与 `./preset`。**全仓唯一调色板是 `src/app.css`。** 证据：`packages/theme/src/index.ts`、`tokens.ts`、`package.json`、git 历史本条目。

### 5.2 颜色 Token（暗色为默认值）
| 语义 | Token | 暗色值 | 亮色值 | 证据 |
|---|---|---|---|---|
| 画布 | `--background` | `#121418` | `#fafafa` | app.css:41,124 |
| 表面阶梯 | `--surface-1/2/3` | `#121418 / #1b1e24 / #252931` | `#f3f4f7 / #f7f8fa / #eceff3` | app.css:44-46,129-131 |
| 卡片 | `--card` | `#1b1e24` | `#ffffff` | app.css:48,133 |
| 弹层 | `--popover` | `#252931` | `#ffffff` | app.css:50,135 |
| 品牌主色（ink/焦点环） | `--primary` | `#f28a7d` | `#c92a2a` | app.css:53,138 |
| CTA 实底 | `--primary-solid`(+hover) | `#e06a5b`（`#e97a6b`） | `#c92a2a`（`#b32525`） | app.css:57-58,144-145 |
| 文字四级 | `--ink-1/2/3` | `#e6e8ec / #a7b0bf / #8a94a6` | `#14161b / #3e4450 / #6a7280` | app.css:76-78,163-165 |
| 边框 | `--border` / `--hairline` | `#2a2f37` / `#23272e` | `#e6e9ee` / `#eef0f3` | app.css:70-71,157-158 |
| 输入边 | `--input` | `#333944` | `#d9dde3` | app.css:72,159 |
| 语义 | `--success/-warning/-caution/-info/-review/-ai/-stopped` | 见 app.css:167-179 | 见 app.css:80-92 | — |
| 图表类型色 | `--chart-domain/range/evidence/intent` | 见 app.css:184-187 | 见 app.css:97-100 | — |
| 遮罩 | `--overlay` / `--overlay-strong` | rgba(6,8,12,.45/.62) | rgba(20,22,27,.42/.58) | app.css:104-105,189-190 |

- **[已确认]** 暗色设计为"暗表面而非反转亮色"：画布 `#121418`（纯黑会晕光）、文字 `#e6e8ec`（≈15:1）、亮度阶梯 `#121418 → #1b1e24 → #252931`，每个 token 对应一级 elevation。证据：`src/app.css:110-122,127-131`、`packages/theme/src/tokens.ts:45-49`。
- **[已确认]** `--primary` 与 `--primary-solid` 是同一品牌色的两种亮度用途：前者是暗底上的"主色 ink / 2px 标记 / 焦点环"，后者是 CTA 实底（与深色标签保持 AA）。新增 UI 区分使用。证据：`src/app.css:140-145,55-58`。
- **[已确认]**（2026-11-28 裁决）不引入 `--ink-disabled`：禁用是交互态不是文字层级，由组件级 `disabled:opacity-40` 承担（§8.4）；`app.css:35` 注释中的该词随之修订删除。

### 5.3 字体
- **[已确认]** sans：`Inter, MiSans, PingFang SC, Microsoft YaHei, Noto Sans SC, system-ui, …`；mono：`JetBrains Mono, Cascadia Code, SFMono-Regular, Menlo, Consolas, monospace`。证据：`src/app.css:273-275`。字体不随主题变化。
- **[已确认]** 字号阶梯（`@theme inline` 文本角色，`src/app.css:251-271`）：

| 角色 | size / line-height | 用途 |
|---|---|---|
| `text-eyebrow` | 11/16, tracking 0.08em | 标题/指标上方的小标签（CJK 保持原样） |
| `text-caption` | 12/18 | 说明行 |
| `text-ui` | 13/20 | 控件文字（Button 默认） |
| `text-body` | 14/22 | 正文（body 默认 14px/1.55，app.css:329-330） |
| `text-body-lg` | 15/24 | 强调正文 |
| `text-h4` | 15/22 600 | 卡内小节标题 |
| `text-h3` | 17/25 600 | 区块标题 |
| `text-h2` | 20/28 700 | 页标题默认 |
| `text-h1` | 24/32 700 | 页标题（≥2200px） |
| `text-stat` | 26/1.1 | 指标数值 |

- **[已确认]** 正文不小于 12px；11px 只允许 mono 元信息（ID、计数）与 badge；全 UI 最小 11px（2026-11-28 起强制，见下条）。证据：`src/app.css:246-249`。
- **[已确认]**（2026-11-28 裁决）最小字号 11px 已全仓强制执行：src 中全部 `text-[10px]/[10.5px]`（63 处，22 个文件）已升为 `text-[11px]`，grep 零残留；`.zrcin-eyebrow` 等自建工具类与 `text-*` 角色并存且数值一致。**新增代码禁止 `text-[10px]` 与任意值字号**——先用 `text-*` 角色；角色缺失时 `text-[11px]` 仅限 mono 元信息/badge。
- **[合法变体]** mono + `tabular-nums`（`.zrcin-mono` / `.zrcin-nums`，`app.css:512-521`）：仅用于 ID、时间、计数、指标数值，需要列对齐的场景。

### 5.4 圆角
- **[已确认]** 基准 `--radius: 0.5rem`；`rounded-sm = -2px`、`rounded-md = 基准`、`rounded-lg = +2px`、`rounded-xl = +6px`。证据：`src/app.css:39,241-244`。
- **[已确认]** Button/控件默认 `rounded-md`；Badge 默认 pill（`rounded-full`）、`size="sm"` 为方角（`rounded`）。证据：`packages/ui/src/button.tsx:7`、`badge.tsx` size 定义。
- **[合法变体]** `rounded-full` 限 pill 形态：Badge default、Chip、StatusIndicator 非紧凑态。密集上下文用方角（Badge sm / StatusIndicator compact）。证据：`packages/ui/src/badge.tsx`、`chip.tsx`、`status-indicator.tsx`。

### 5.5 边框、阴影、层级
- **[已确认]** 卡片配方唯一：`.zrcin-panel` = card 底 + 1px `border 63% hairline` 混合边 + 亮色 `0 1px 2px 7%` 软影 / 暗色 `--shadow-soft`。证据：`src/app.css:423-432`。
- **[已确认]** 阴影 Token：`--shadow-soft`（静态卡）/ `--shadow-lifted` / `--shadow-elevated`（浮层），暗色 chrome 用深低扩散阴影。证据：`src/app.css:277-280`。
- **[已确认]** 浮层（Dialog/Sheet/Popover/确认框）用 `--shadow-elevated` + `--overlay`/`--overlay-strong` 遮罩；Page 骨架与 z-index 规约见 `main.tsx:39-57`（skip-link z-100）与 Radix 默认层级。
- **[已确认]** 选中/按压态用 `--surface-3` 洗色，不用主色底；导航当前项例外（主色 9% 混底 + 3px 左条）。证据：`src/app.css:129-131,402-414`。
- **[合法变体]** 嵌入块 `.zrcin-inset`（surface-2 72% + hairline 边）用于卡内的 metric 条、日志井、内嵌列表——这是"卡中之卡"的唯一配方。证据：`src/app.css:491-495`。

### 5.7 页面纵向间距与内容宽度（2026-11-28 裁决）
- **[已确认]** 页面级纵向间距只有两档，按信息密度选择：
  - **卡片拼贴页**（Overview、Projects、Fleet、Settings、Access）：区块间 `space-y-5`（20px）；
  - **高密度分栏/流/表格页**（Runs、Messages、ProjectState、Assets）：列/区块间 `gap-3` / `space-y-3`（12px）。
  禁止 `space-y-6/7` 与其他中间值；卡内相邻块默认 `space-y-3`。
- **[已确认]** 内容宽度三档：
  - **全宽**（不限宽）：表格/流/分栏详情页（Runs、Messages、ProjectState、Assets、Graph）；
  - **工作台 `max-w-[1680px]`**：Overview、Settings；
  - **列表 `max-w-[1440px]`**：Projects、Fleet、Access；
  - 阅读页 `max-w-3xl`（Knowledge）与表单页 `max-w-5xl`（ExternalActions）是阅读量度的 [合法变体]。
- **[已确认]** 滚动页面的纵向 padding 一律复用 `pageBodyPad`（`py-4 sm:py-5 3xl:py-6`，`src/components/Page.tsx` 导出），与 `pageGutter` 组合，禁止复制字面量。

### 5.6 尺寸与控制高度
- **[已确认]** 控件高度 Token：`--zrcin-control: 36px`、`--zrcin-control-sm: 32px`；≥1440px 升 38/34，≥2200px 升 40/36。证据：`src/app.css:656-667`。
- **[已确认]** Button 尺寸：default（36px）、sm（32px）、xs（h-6/24px，11px 字，rail/toolbar 微操作专用）、lg（h-11）、icon / icon-sm / icon-xs。证据：`packages/ui/src/button.tsx:23-34`。
- **[已确认]** 导航项 `min-h-10 px-3 py-1.5 text-ui`，图标 16px。证据：`src/components/SideNav.tsx:46-51`。
- **[合法变体]** rail/工具条密度场景（XS + 11px）vs 表单场景（default + 13px）；`xs` 不得用于页面级主操作。

---

## 6. 公共组件目录、变体、状态与复用规则

### 6.1 组件清单与复用边界
组件库 `@cyber/ui`（`packages/ui/src/`，约 35 个，清单见 `packages/ui/README.md`）。视图层实际使用面（grep 统计，2026-11-28）：

| 组件 | 使用文件数 | 角色 | 复用规则 |
|---|---|---|---|
| `Button` | 76 | 唯一按钮原语 | variant: default/destructive/outline/secondary/ghost/link/soft；每视图仅一枚 default 主 CTA（PageHeader actions） |
| `Callout` | 61 | 动作反馈（错误/警告/信息/成功） | 内联反馈唯一手段，见 §8.3 |
| `Panel`（`Page.tsx` 内，非 ui 包） | 37 | 页面卡片事实标准 | 新卡片一律 `Panel` 或 `zrcin-panel` |
| `Badge` | 53 | 状态/标签 chip | 12 variant，语义色用 `x/12 底 + x/25 边 + x 文字` 模式 |
| `Field` | 25 | 表单 label + error 行 | 见 §7.1 |
| `EmptyState` | 33 | 空态 | 新空态禁止手写 |
| `Dialog` | 22 | 模态 | Radix 封装 |
| `StatusIndicator` | 15 | 状态徽标 | 8 种 StatusKind |
| `Chip` | 9 | 可切换筛选 chip | active 用软主色，自带 aria-pressed |
| `Sheet` | 5 | 侧滑面板 | 窄屏 rail 抽屉等 |

- **[已确认]**（2026-11-28 裁决）死 `Card` 组件已删除（视图层 0 import；`card.tsx`、导出与 README 行一并移除）。**页面卡片一律 `Panel`/`zrcin-panel`，组件库不存在 Card。**
- **[已确认]**（2026-11-28 裁决）页签语义收敛为一条规则：`role=tablist` + `aria-selected` + roving tabindex（方向键/Home/End）。`@cyber/ui` Tabs（Knowledge 使用）与 Settings 本地 `SettingsTabs`（含完整键盘支持）均符合；新增页签二选一，键盘行为必须齐，`.zrcin-settings-tabs` 是 Settings 的皮肤类。`ResultLine` 仍 0 调用，下次清理评估删除。
- **[已确认]** `ToggleGroup`、`Collapsible`、`Meter`、`StatTile`、`FileDrop`、`DisclosureCard`、`ListRow`、`ThemeToggle`、`ScrollArea`、`Tooltip`、`Popover`、`DropdownMenu`、`ContextMenu`、`Switch`、`Checkbox`、`Select`、`Textarea`、`Input`、`Separator`、`Skeleton*`、`Spinner` 可直接复用，不重造。证据：`packages/ui/README.md:9-15`。

### 6.2 核心组件细则
- **Button**（`packages/ui/src/button.tsx`）
  - 何时用：一切可点动作。`default`=每视图唯一主 CTA；`destructive`=危险实底；`outline`/`ghost`=次级；`soft`=toolbar/rail 的"内嵌/启动"轻主色；`link`=内联链接。
  - 关键状态：`active`（切换态，软主色 + `aria-pressed`）；disabled = `opacity-40 + pointer-events-none`；focus-visible ring `ring-ring/60`。
  - 禁止：手写 `bg-primary/10 text-primary` 按钮；用 ghost+红色 class 冒充 destructive（存量见 §8.2）。
- **Badge**（`badge.tsx`）：语义色只走既定 variant；新增语义 = 新 CSS 变量 + 新 variant，不得内联色值；禁止 critical/high/low 变体。
- **StatusIndicator / StatusDot**（`status-indicator.tsx`）：StatusKind `idle/running/success/error/pending/warning/info/online`；running 与 pending 点自带 `animate-pulse`；`online` 用 `--primary`。运行态语义先查此表再选色。
- **EmptyState**（`empty-state.tsx`）：结构 = recessed 图标块 + 单行标题 + 一句"这里会出现什么"；`compact` 用于面板内，完整态用于页面；必须带 `action`（若可操作）。禁止手写空态（存量冲突见 §8.1）。
- **Skeleton / SkeletonCard / SkeletonList**（`skeleton.tsx`）：骨架是全局加载事实标准（40 文件引用），自带 `animate-pulse`；容器应标 `aria-busy`。
- **Callout**（`callout.tsx`）：tone `destructive/warning/info/success`；自带 `role="status"`——错误场景的语义问题见 §8.3。
- **Field**（`field.tsx`）：只渲染 label/error 文案，不生成 error id。**[已确认]**（2026-11-28 裁决）保持「只管渲染」，不自动 clone 注入 aria 关联（对 Select 等 forwardRef 控件脆弱）；**调用方必须手写** `aria-invalid` + `aria-describedby`，范例 `Settings.tsx` 的 `describedBy()`/`numberDescribedBy()`，代码评审按此验收。
- **ConfirmProvider/useConfirm**（`confirm-dialog.tsx`）：全应用唯一确认框（`main.tsx:104` 挂载，中文标签）。

---

## 7. 表单、表格、导航、弹窗、反馈与危险操作规则

### 7.1 表单
- **[已确认]** 控件：`Input`/`Textarea`/`Select`(Radix)/`Checkbox`/`Switch`；标签用 `Field`；输入边 `--input`，输入底亮色 `--bg-input` 类（暗色随面板）。证据：`packages/ui/src/input.tsx` 等。
- **[已确认]** 校验失败视觉走原生 `:user-invalid` 或 `data-user-invalid="true"`（与 `aria-invalid` 同一次更新写入，可见态与播报态不漂移），边框转 `--destructive`。证据：`src/main.tsx:28-36`。
- **[已确认]** 保存设置的请求体形状以服务端为准：每张产品卡只发自己的字段，回读以刷新投影为准；新卡片照 `TrafficCaptureCard.tsx` 的 `persist()` 写。证据：`AGENTS.md` §硬规则。
- **[合法变体]** Settings 面板密度：`.zrcin-settings` 覆盖 panel header 最小高 3.25rem、横向 1.125rem、标题 15px，input 高 `--zrcin-control`。证据：`src/app.css:669-678`。

### 7.2 表格与列表
- **[已确认]** 表格内嵌于 `Panel`（body `p-0`），行 hover 用 `.zrcin-hover-row`（surface-2 80% 洗色）；窄容器用 `ul.zrcin-inset` 列表替代表格（如 Assets 内嵌列表）。证据：`src/views/Assets.tsx:146,332,387`、`src/app.css:569-574`。
- **[已确认]**（2026-11-28 裁决）不引入 Table 组件（非目标）：表格一律 `Panel` + `bodyClassName="p-0"` + `.zrcin-hover-row` 行 hover + 表头 sticky（`bg-surface-2`、11px），窄容器降级为 `ul.zrcin-inset` 列表。证据：`Assets.tsx:146`、`Fence.tsx:634`。

### 7.3 导航
- **[已确认]** 双层壳：全局壳 `GlobalShell` + 项目壳 `GraphView`，都是"左 rail + 右主列"；rail 宽 lg 216px / xl 228px，窄屏变 52px 顶栏 + Sheet 抽屉（宽 280px / max 85vw）。证据：`src/views/GlobalShell.tsx:108,140`、`src/views/GraphView.tsx:909`、`src/components/ConsoleRail.tsx:67,71,80`。
- **[已确认]**（2026-11-28 调整）全局导航顺序以 `src/views/GlobalShell.tsx` 的 `GLOBAL_NAV` 数组为唯一来源：态势 / 项目 / 世界知识 / 漏洞库 / 规则库 / 通知中心 / **围栏 / 设置**（「设置」与「围栏」已互换，围栏在前）；`PAGE_LOADERS` 同步保持同序。调整顺序只改数组，不改 `?view=` 深链接 id。
- **[已确认]** 导航当前项：`aria-current="page"` + 主色 9% 混底 + 左侧 3px 主色竖条（CSS 由 `aria-current` 驱动，组件不用额外 class）。证据：`src/components/SideNav.tsx:34`、`src/app.css:402-414`。
- **[已确认]** 页签 `TabBar`：`role="tablist"` + `aria-selected` + roving tabindex 方向键；激活态是抬升 surface（非主色）。证据：`src/components/TabBar.tsx:62-99`。
- **[已确认]**（2026-11-28 裁决）语义分派规则：**导航占位** = `aria-current="page"`；**列表当前项**（选中一行）= `aria-current="true"`；**可切换筛选/工具** = `aria-pressed`（Button `active` / Chip 自带）。三种都是正确语义，禁止混用场景。
- **[已确认]**（2026-11-28 修复）Settings 页签已进 URL：`?tab=` + `replaceState`（不刷历史栈）+ `popstate`/`zrcin:navigate` 回步（`src/views/Settings.tsx` `useSettingsTab`）。**所有页签组的状态必须进 URL。**

### 7.4 弹窗
- **[已确认]** 模态 = `Dialog`（Radix），侧滑 = `Sheet`，轻交互 = `Popover`/`Tooltip`/`DropdownMenu`/`ContextMenu`；确认框一律 `useConfirm`。遮罩 token 见 §5.5。证据：`packages/ui/README.md:13`。
- **[已确认]** 导航切换瞬时无过渡（不开 View Transitions）；原生 `<dialog>` 的滚动链与 `closedby` 兜底已全局安装。证据：`src/main.tsx:8-19,68-96`。

### 7.5 反馈与危险操作
- 见 §8；危险操作补充：
- **[已确认]**（2026-11-28 修复）确认框初始焦点落在「取消」键（`onOpenAutoFocus` + cancelRef，`packages/ui/src/confirm-dialog.tsx`），打开后 Enter 不会误触危险动作；Esc/遮罩点击一律 resolve false。
- **[已确认]**（2026-11-28 裁决）危险操作规则：**触发删除/暂停类不可逆动作的确认一律 `useConfirm({ destructive: true })`**（Notifications、GraphView 已补齐）；触发按钮——页面级/对话框级用 `variant="destructive"` 实底，行内/菜单内用 `ghost` + `text-destructive`（后者是密度场景的 [合法变体]，实底红满屏会互相尖叫）。

---

## 8. 状态规范：加载、空、错误、成功、禁用、无权限

### 8.1 加载态
- **[已确认]** 路由/chunk 加载 = `Boot` + `PageSkeleton`（仅 3 个 Suspense 调用点）；数据加载 = 骨架屏（`SkeletonList`/`SkeletonCard`/`Skeleton`），容器标 `aria-busy`。证据：`src/App.tsx:25-56`、`src/components/PageSkeleton.tsx`、`src/views/GraphView.tsx:985,1002`、`src/views/GlobalShell.tsx:167`。
- **[已确认]** `Spinner` 只用于按钮/控件内忙碌态（54 处均如此），禁止整页 Spinner。证据：grep 统计 + `src/views/Settings.tsx:346`、`src/components/ChatComposer.tsx:243`。
- **[已确认]**（2026-11-28 裁决）加载规则：**骨架容器必须 `aria-busy="true"`**（Rules/Vulns 已补）；轮询刷新不重放骨架，只禁用刷新按钮；`useLoad` 的 `firstLoad` 语义为标准写法，`loading &&` 只用于允许并存骨架的局部块。
- **[合法变体]** 轮询刷新不触发骨架（数据已在场），只变 `aria-busy`/禁用刷新按钮。

### 8.2 空态
- **[已确认]**（2026-11-28 修复后）空态与错误互斥：空态条件必须是 `!loading && !error && empty`（范式 `Reports.tsx:369`、`Traffic.tsx:206`）。Vulns/Rules/Shells/Assets/Evidence 的并存已修，`Nodes` 已补渲染 `list.error`（含重试）。**新增列表必须沿用该条件。**
- **[已确认]** 空态用 `EmptyState`（33 文件 63 处）：compact 态在面板内、完整态在页面级；有动作时必须给 action。
- **[已确认]**（2026-11-28 裁决）空态只有三种合法形态，按容器选择：
  1. **面板级/页面级**：`EmptyState`（compact 在面板内，完整态在页面级）；
  2. **内嵌窄列/流式**：单行 caption `text-[12px] leading-5 text-ink-3`（流事件、历史版本、指标卡内的"暂无"，2026-11-28 已把违规的 11px 统一到 12px）；
  3. **画布浮层**：浮卡（AssetGraphPanel 形态，浮在图上时唯一合法）。
  带指导文案的空态（如 ScopeRulesCard 的规则引导）可用 hairline 边框盒；禁止其他自创样式。

### 8.3 错误与成功反馈
- **[已确认]** 无 toast 库；动作反馈唯一手段是内联 `Callout`（196 处）+ 本地 note 状态；`OperatorAlerts` 浮层只承载操作员消息，不是动作回执。新增反馈禁止引入 toast。证据：grep + `src/components/OperatorAlerts.tsx:58`。
- **[已确认]**（2026-11-28 裁决）错误文案统一「<动作>失败：<原因>」（如「读取失败：」「保存失败：」）；裸错误串禁止直出（Settings 已修）。原因文本可带后续建议，但前缀结构不变。
- **[已确认]**（2026-11-28 修复后）`Callout` 的播报语义由 tone 决定：`destructive` → `role="alert"`（assertive），其余 → `role="status"`（polite）；关闭键 `aria-label="关闭"`。证据：`packages/ui/src/callout.tsx`。
- **[已确认]**（2026-11-28 裁决）成功提示驻留到下一次同卡动作（不自动消失、不加超时）：控制台是审计面，回执消失会让操作员怀疑结果；滞留代价由下一次动作自然清除。证据：`Rules.tsx`、`Settings.tsx`、`Workers.tsx` 等 20 处 `setNotice('')` 模式。
- **[已确认]** 语义色即判定：success/warning/caution/info/review/ai/stopped 各自含义见 `src/app.css:27-32` 注释（`review`=独立核查进行中，`stopped`=被显式停止，两者不得混用 info/destructive）。

### 8.4 禁用态
- **[已确认]**（2026-11-28 裁决）禁用态统一 `disabled:opacity-40`（Input/Textarea 保留 `bg-muted` 凹陷面 + 40% 透明）；不引入 `--ink-disabled` 变量——层级语义由 ink 承担，禁用是交互态不是文字层级。证据：`packages/ui/src/{button,input,textarea,select,switch,tabs}.tsx`。
- **[已确认]**（2026-11-28 裁决）禁用语义用原生 `disabled`，不引入 `aria-disabled` 双写；需要解释禁用原因时写在相邻文案或组级说明里，不依赖悬停 tooltip（触屏也没有 tooltip）。

### 8.5 无权限态
- **[已确认]**（2026-11-28 裁决）无权限/不可用态 = `EmptyState`（icon 用 ShieldOff/ShieldAlert 系）+ 一句原因 + 可用动作；不新建专用组件、不展示原始错误码。证据：`src/lib/access.ts` 的权限模型 + `EmptyState` 组件。

---

## 9. 响应式策略（桌面 / 平板 / 手机）

- **[已确认]** 两套断点各司其职（注释明确）：**结构布局走容器查询**（`@container` 22 处、`@3xl` 56 处、`@4xl` 22 处；图区命名容器 `graph`），**视口断点只管留白/密度**（sm 114 处、xl 106 处、lg/md 各 28 处、2xl 3 处）。证据：`src/app.css:692-716,815-818`、grep 统计。
- **[已确认]** 全视口 shell 用 `100dvh`（动态视口）回退 100%；`env(safe-area-inset-*)` 进入图区 gutter 计算。证据：`src/app.css:289-307,720-724`。
- **[已确认]** 窄屏 rail → 顶栏 52px + Sheet 抽屉（280px / max 85vw）；容器变窄时 `WorkspaceSidebar` 降级为 disclosure。证据：`src/components/ConsoleRail.tsx:67-80`、`src/components/WorkspaceSidebar.tsx:24,28`。
- **[已确认]** 触控目标：`pointer: coarse` 下 dock 拖柄从 8px 放大到 24px（WCAG 2.5.8）。证据：`src/app.css:803-812`。
- **[已确认]** 图区（`graph` 容器）内的列显隐、工具条折叠、时间轴重排全部由容器查询驱动（`<44rem/<40rem/<38rem/<26rem`），viewport 宽度无权改变它们。证据：`src/app.css:825-996`。
- **[已确认]** 页头行高上限由标题行决定（`text-h2` 28px / `text-h1` 32px）：页头纵向 padding `py-2.5 sm:py-3 3xl:py-3.5`、换行间距 `gap-y-1.5`；页头动作一律 `size="sm"`（不出现 default/xs 控件），标题单行 `truncate`、副标题 `line-clamp-2`——长文案只截断、不撑高横幅。证据：`Page.tsx:79-105`、`PageSkeleton.tsx:23`、`App.tsx`（Boot 镜像）。
- **[合法变体]** 超宽屏密度：≥1440 与 ≥2200 提升控件高度与页头字号（`text-h2`→`text-h1`）、页边距加到 `px-10/py-6`。证据：`src/app.css:656-667`、`Page.tsx:30,90,135`。
- **[已确认]**（2026-11-28 裁决）2200px 已收敛为命名断点 `3xl`（`src/app.css` `@theme inline` 的 `--breakpoint-3xl: 2200px`），src 中 `min-[2200px]:` 零残留；app.css 的 `@media (width >= 2200px)` 只管 CSS 变量（控件高度），两者分工明确。新增超宽样式一律写 `3xl:`。

---

## 10. 主题规则（浅色 / 深色）

- **[已确认]** 双主题 `dark | light`，**默认 dark**；选择存 `localStorage['aspect-theme']`；`index.html` 首帧内联脚本防闪（先于渲染把 `.dark` 与 color-scheme 落到 `<html>`）。证据：`packages/theme/src/ThemeProvider.tsx:4-31`、`index.html:10-27`。
- **[已确认]** 切换机制：`ThemeProvider` toggle `.dark` 类 + `colorScheme` + 派发 `zrcin:themechange` 事件（canvas 等非 DOM 消费者监听重读）+ 同步 `meta[name=theme-color]`。证据：`ThemeProvider.tsx:42-55`。
- **[已确认]** 亮暗不是简单反转：两套值各自对照 AA 设计（暗色用去饱和亮 tint，亮色加深）；图表类型色、遮罩、switch knob 全部 token 化双份。证据：`src/app.css:38-192`。
- **[合法变体]** canvas 层（`src/graph/canvas-theme.ts`）有 19 个默认 hex + rgba 常量——这是**唯一允许离屏 hex 的地方**（canvas 不吃 CSS 变量，需 JS 读值），且必须从 CSS Token 读起并监听 `zrcin:themechange`。`NodeTerminal` 的回退 hex（48,61-63）同属此类。证据：`src/graph/canvas-theme.ts:19-39,82-121`。
- **[已确认]** 新组件写样式时**不需要**写 `.dark` 分支——工具类经 CSS 变量自动双主题；只有 CSS 自定义部分（app.css 的 zrcin-* 工具类）需要成对写两份。

---

## 11. 内容、图标、图片、动效与无障碍要求

### 11.1 图标
- **[已确认]** 图标库 `lucide-react`，单一来源；导航图标 16px，图区工具图标 `clamp(16px,1.05cqi,19px)`。证据：`package.json`、`SideNav.tsx:48`、`app.css:864-867`。
- **[已确认]** 品牌资产在 `public/logo/`（mark / bolt / wordmark × accent / black / gray / white / brand）与 `public/favicon.svg`；暗色亮色各有变体，不得拿 CSS filter 反色伪造。证据：`public/logo/`。
- **[已确认]**（2026-11-28 修复）rail 品牌条（`.zrcin-rail-brand`）只允许中性 `surface` 亮度阶梯，禁止 `--primary` 色相晕染：旧的 `radial-gradient(ellipse at top left, primary 11%)` 在亮色主题左上角形成粉色色块，与纸白/灰色系冲突；现改为 `surface-2 → surface-1` 的中性竖向渐变。品牌区不是判定结果，语义色不得作装饰（§4）。证据：`src/app.css:401-404`。

### 11.2 文案与占位
- **[已确认]** 界面语言中文；确认框按钮「确定/取消/关闭」（`main.tsx:104`）；文案做减法（AGENTS.md）。中文正文不加 letter-spacing（2026-11-28 裁决：CJK 字距交给字体渲染，`zrcin-eyebrow` 的 0.08em 是唯一例外，仅限小标签）。
- **[已确认]**（2026-11-28 修复后）`Spinner` 读屏文案唯一（传 label 用可见 label，否则 sr-only「加载中」，不再重复播报），默认文案中文。证据：`packages/ui/src/spinner.tsx`。
- **[已确认]**（2026-11-28）读屏英文残留已清理：Callout「关闭」、Spinner「加载中」；`aria-current` 分派与 Field 约定见 §7.3、§6.2。

### 11.3 动效
- **[已确认]** 允许的动效全集：按钮/交互 120ms 颜色过渡 + 按压 `scale 0.985`（1px settle）；不确定进度条 `zrcin-progress-indeterminate`；骨架 `animate-pulse`；StatusIndicator running/pulse 点；图区 canvas 动效（运动即信息）；登录后首次进入的视差转场。**其余入场/装饰动效禁止。** 证据：`src/app.css:377-390,587-646`、`src/components/WelcomeTransition.tsx`。
- **[已确认]** 登录转场是全应用唯一允许的一次性入场动效：首要触发信号是外壳在表单登录成功回跳时附的一次性 `?welcome=1`（`src/lib/welcome.ts` 读后用 `replaceState` 清除；外壳设 `Referrer-Policy: no-referrer`，referrer 不可靠），另有 401 跳登录前的会话标记与 `/login` 来路兜底；单浏览器会话仅播一次，任意按键/点击/滚轮立即跳过；三幕 2.4s（品牌确认 600ms → 视差下潜 1300ms → 与 rail Brand 元素 FLIP 交棒 500ms），终点帧与页面首帧同构。动效全部走 Web Animations API，**不向 app.css 添加关键帧**（`fa3-app-css` 把 `animation:` 钉死为唯一的 `zrcin-progress`）；reduced-motion 或无 WAA 时退化为品牌淡入后直切。
- **[已确认]** reduced-motion 策略：保留颜色反馈、去掉位移类过渡；持久循环动画 `animation-iteration-count: 1` 兜底；不做全局 0.01ms 时长覆盖。证据：`src/app.css:616-647`。

### 11.4 无障碍
- **[已确认]** 全局 `:focus-visible` 2px ring（offset 2px，`--ring` 70% 混色），命中 a/button/[role=button]/[role=tab]/summary；skip-link 是 shell 第一个 tab 停靠点。证据：`src/app.css:346-350`、`src/main.tsx:37-57`。
- **[已确认]** `aria-current` 驱动导航高亮；TabBar roving tabindex + 方向键；GraphCanvas 支持 Escape + `aria-keyshortcuts`。证据：`SideNav.tsx:34`、`TabBar.tsx:62-81`、`GraphCanvas.tsx:1624,1704`。
- **[已确认]**（2026-11-28 裁决汇总）aria 语义三分派（page/true/pressed，§7.3）；Field 显式关联（§6.2）；读屏文案中文且不重复（§11.2）。长列表行键盘导航为非目标。
- **[已确认]**（2026-11-28 裁决）长列表不做行级键盘导航（非目标）：行内动作按钮可 Tab 到达、TabBar/SettingsTabs 已有 roving tabindex、图区有 Escape，覆盖了真实操作路径；引入 j/k 式导航属新能力，需单独立项。

---

## 12. 技术实现约束

- **[已确认]** 栈：React 18.3 + TypeScript 5.9 + Vite 6 + Tailwind CSS 4（CSS-first，无 tailwind.config；`@source` 显式指向 packages 保证类生成，`src/app.css:1-13`）+ Radix UI 原语 + cva + `cn()`（clsx + tailwind-merge）。证据：`package.json`、`packages/ui/src/*`。
- **[已确认]** 无路由库：自研 `src/lib/navigation.ts`（`pushState` + `zrcin:navigate` 事件 + `useSyncExternalStore`）；URL 规约 `/p/<id>/` 项目、`/g/` 实例、`?view=`/`?tab=`。禁止引入 react-router。证据：`src/lib/navigation.ts:28-39`、`src/App.tsx:59-63`。
- **[已确认]** 图标只经 lucide-react；禁止引入图标库或内联 SVG 图标集（品牌 logo 除外）。
- **[已确认]** 包结构：`@cyber/ui`、`@cyber/theme` 为 source-only workspace 包（无构建、不发布），由 tsconfig paths / vite alias 解析。证据：`pnpm-workspace.yaml` 注释、`packages/*/vite.config.ts`。
- **[禁止]** 新增语义重复能力：第二个确认框、toast、日期库、状态色板、字号体系、路由方案、CSS 变量第二来源（globals.css/tokens.ts 属于待清理遗留，见 §5.1）。
- **[已确认]** 门禁：`pnpm -s typecheck` 与 `pnpm -s test`（Node 内置 test，`tests/*.test.ts`，组件真渲染断言）；测试总数写进提交说明。证据：`AGENTS.md` §硬规则/交付纪律。

---

## 13. 新页面开发流程与验收清单

**流程：**
1. 读本文 + `AGENTS.md` + `src/app.css` 头部注释。
2. 在 `src/views/` 找结构最相近的页面照抄骨架；优先复用 §6.1 组件。
3. 页面 = `Page`（含 eyebrow/h1/actions）→ `Panel` → `zrcin-inset`；数据层照抄既有 `useLoad/usePoll` + `firstLoad` 页面。
4. 提交前过门禁；UI 变更涉及 Token/组件边界时同步更新本文。

**验收清单（每项可验证）：**
- [ ] 无硬编码颜色类/任意色值（canvas 除外）；grep `#[0-9a-f]{3,8}` 与 `text-\[#|bg-\[#` 无新增命中。
- [ ] 无 `text-[10px]`/任意值字号；间距只用两档（space-y-5 / gap-3）且符合 §5.7 页型；宽度符合三档（全宽 / 1680 / 1440）。
- [ ] 页签状态进 URL（`?tab=`）；刷新/回链后状态保持。
- [ ] 无 `text-[10px]`/`text-[10.5px]`；正文 ≥12px，11px 仅 mono 元信息/badge。
- [ ] 页头走 `Page` 组件（eyebrow + text-h2 + actions），不自建页头；每视图仅一枚 default CTA。
- [ ] 卡片只用 `Panel`/`zrcin-panel`；卡内嵌入用 `zrcin-inset`；未 import `Card`。
- [ ] 加载 = Skeleton + `aria-busy`；空态 = `EmptyState`；错误 = `Callout` 且**错误时不出空态**；危险操作有 `useConfirm({destructive:true})`。
- [ ] 导航高亮 `aria-current="page"`；可切换控件 `aria-pressed`；键盘 Tab/方向键/Escape 走查通过。
- [ ] 固定视口检查：1280px、≥2200px 两档控件高度/页头字号正确；窄容器下列为列表形态。
- [ ] 暗色默认 + 亮色切换后无对比度肉眼劣化；`meta[name=theme-color]` 跟随。
- [ ] `pnpm -s typecheck && pnpm -s test` 通过。

---

## 14. 历史冲突、待确认项与建议迁移顺序

### 14.1 建议迁移顺序（按影响 × 成本）

> **2026-11-28 修复轮**：顺序 1、2、3 已全部执行并通过门禁（`pnpm -s typecheck` + `pnpm test`，921 测试全过），C1、C6、C14、C16 连带关闭，详见下表与 §15 证据索引「修复轮」。
> **2026-11-28 裁决轮**：剩余全部历史冲突（C2–C5、C7–C13、C15、C17）与待确认项（Q1–Q7）由维护者授权后裁决并落地，同样通过门禁；本文档自此没有未决的 [历史冲突]/[待确认] 项，后续新规则变更走 §1.4 流程。

1. **空态/错误并存**（§8.2）：✅ 已完成——Vulns/Rules/Shells/Assets/Evidence 空态条件补 `!error`；Nodes 补渲染 `list.error`（含重试按钮）；Vulns/Rules 骨架容器补 `aria-busy`。范式统一为 `!loading && !error && empty`。
2. **旧主题三件套清理**（§5.1）：✅ 已完成——删除 `packages/theme/src/globals.css`（该文件本就无 import，类 `.aspect-theme-root` 原本即无生效样式，删除是零行为变更）与 `tailwind-preset.ts`；`tokens.ts` 裁剪为仅 `Theme/ThemeContextValue/ThemeContext/useTheme`（`getTokens/tokensToCSS/ThemeTokens` 移除）；theme 包 `package.json` 移除 `./globals.css`/`./preset` 导出与 tailwindcss 3 devDep，lockfile 已同步。现只余 `app.css` 一套 Token。
3. **反馈语义**（§8.3/§11.2）：✅ 已完成——`Callout` 在 `tone="destructive"` 时渲染 `role="alert"`（其余保持 `role="status"`），关闭键 `aria-label` 改中文「关闭」；`Spinner` 默认读屏文案改「加载中」，可见 label 与 sr-only 互斥不再重复播报；`Settings` 模型网关读取错误补「读取失败：」前缀（其余视图文案已符合「<动作>失败：」模式）。

### 14.2 历史冲突登记簿（均不得在新增代码中复制）
| # | 冲突 | 证据 | 候选方案 |
|---|---|---|---|
| C1 | ~~三套遗留 Token~~ **已关闭（2026-11-28）**：globals.css 与 tailwind-preset.ts 已删除，ThemeTokens 死面已裁剪，现仅剩 `src/app.css` 一套 Token | §5.1、§14.1 迁移顺序 2 | — |
| C2 | ~~字号任意值/10px~~ **已裁决（2026-11-28）**：10/10.5px 全部升 11px（63 处），禁新增任意值字号 | §5.3 | — |
| C3 | ~~页面级间距四套~~ **已裁决（2026-11-28）**：两档 space-y-5（卡片页）/ gap-3（密度页），space-y-6/7 已清零 | §5.7 | — |
| C4 | ~~宽度各行其是~~ **已裁决（2026-11-28）**：三档 全宽 / 1680 / 1440；Settings 104rem→1680、Access 1200→1440 | §5.7 | — |
| C5 | ~~死 Card 组件~~ **已裁决（2026-11-28）**：Card 已删除；Settings 定制 header 保留为 [合法变体] | §6.1 | — |
| C6 | ~~Boot 骨架尺寸与真实壳不符~~ **已关闭（2026-11-28）**：Boot 复用 `pageGutter` 并对齐 rail 216/228px、顶栏 52px | `src/App.tsx` Boot、ConsoleRail.tsx:67,80 | — |
| C7 | ~~pageGutter 复制~~ **已裁决（2026-11-28）**：导出 `pageBodyPad`，四个 scroll=false 页面已改为组合常量 | §5.7 | — |
| C8 | ~~Settings 页签不进 URL~~ **已裁决（2026-11-28）**：`?tab=` + replaceState + popstate/zrcin:navigate 同步 | src/views/Settings.tsx `useSettingsTab` | — |
| C9 | ~~小标题混用~~ **已裁决（2026-11-28）**：卡内 Panel title / zrcin-section-title（14px）、页面区块标题 text-h4（15px）、跨 Panel 组标题 text-h3（17px，仅限）；Projects 列表 h2 已改 h4 | §5.3 | — |
| C10 | ~~aria 语义混用~~ **已裁决（2026-11-28）**：page=导航占位、true=列表当前项、pressed=可切换控件 | §7.3 | — |
| C11 | ~~destructive 标记不全~~ **已裁决（2026-11-28）**：Notifications、GraphView 已补 `destructive:true`；行内危险动作 ghost+红字为 [合法变体]，实底红留给确认框与页面级 CTA | §7.5 | — |
| C12 | ~~禁用态两套~~ **已裁决（2026-11-28）**：统一 `disabled:opacity-40`，不引入变量 | §8.4 | — |
| C13 | ~~手写空态~~ **已裁决（2026-11-28）**：定为三形态（EmptyState / 12px 单行 / 画布浮卡），违规 11px 已规范为 12px | §8.2 | — |
| C14 | ~~Callout role 固定 status；错误文案前缀不一~~ **已关闭（2026-11-28）**：destructive → `role="alert"`，Settings 补「读取失败：」前缀。剩余：成功提示滞留策略（见 Q3） | §8.3 | Q3 待裁决 |
| C15 | ~~min-[2200px]~~ **已裁决（2026-11-28）**：命名断点 `3xl`（--breakpoint-3xl），零残留 | §9 | — |
| C16 | ~~GraphView 注释"12 items/3 groups"与实际 16 项漂移~~ **已关闭（2026-11-28）** | GraphView.tsx:135-163 | — |
| C17 | ~~页签实现分裂~~ **已裁决（2026-11-28）**：统一语义规则（tablist+aria-selected+roving），实现二选一，皮肤类保留 | §6.1 | — |

### 14.3 待确认项（2026-11-28 已全部裁决，见上表 Q1–Q7）
| # | 问题 | 需要的信息 |
|---|---|---|
| Q1 | ~~`--ink-disabled`~~ **已裁决（2026-11-28）**：不引入变量，禁用统一 `disabled:opacity-40` | §8.4 |
| Q2 | ~~confirm 初始焦点~~ **已实现（2026-11-28）**：焦点落在取消键 | §7.5 |
| Q3 | ~~成功提示消失策略~~ **已裁决（2026-11-28）**：驻留至下一次同卡动作，不自动消失 | §8.3 |
| Q4 | ~~无权限形态~~ **已裁决（2026-11-28）**：EmptyState + 原因 + 动作，不建专用组件 | §8.5 |
| Q5 | ~~Field 自动 aria~~ **已裁决（2026-11-28）**：保持显式手写，调用方负责 aria-invalid/describedby | §6.2 |
| Q6 | ~~间距与宽度目标值~~ **已裁决（2026-11-28）**：间距两档 space-y-5 / gap-3；宽度三档 全宽 / 1680 / 1440 | §5.7 |
| Q7 | ~~长列表键盘导航~~ **已裁决（2026-11-28）**：非目标；行内控件可 Tab，图区有 Escape | §11.4 |

---

## 15. 审计证据索引

- **账号链快捷切换（2026-11-29）**：项目页头新增 `LlmRouteSwitcher`（`src/components/LlmRouteSwitcher.tsx`，挂载在 `GraphView` controls 的「更多」之前）——Popover 分组面板（家 · 模型为 11px mono 元信息）、行内 icon-xs 箭头与停用、点行即切换（无草稿态）、内联 Callout 反馈；可用号 <2 时整组件返回 null，单号部署页头不变。设置页路由托管时 `RouteChainCard`（`src/components/RouteChainCard.tsx`）替换模型网关表单。纯函数在 `src/lib/llm-route.ts`（分组/状态/写体），测试 `tests/llm-route.test.ts`（RouteList 直接喂文档渲染，不经 Portal）。门禁 pnpm typecheck 通过、pnpm test 940/940；2026-11-29 增量：严格钉住开关（Switch，仅手动指定时出现，开启显示后果说明）与写体/渲染测试，942/942；2026-11-29 二增量：卡片改名「LLM 供应商」，链上时标题行出现唯一的 default 主按钮「添加供应商」，弹 `SupplierDialog`（`SupplierForm` 表单体独立导出供测试直渲，第一把 Key 必填、校验门通过才 `appendConnection` 保存），页头面板底部新增「添加供应商」走 `/g/?view=settings&tab=model&add=supplier` 深链（`wantsAddSupplier` 纯函数解析，打开后 `replaceState` 摘参）；「号」全部改词为 Key，统计行改「N 家供应商 · M 个 Key · K 个可用」，960/960。
- **登录转场 × 态势页改版（2026-11-28）**：`src/components/WelcomeTransition.tsx`、`src/lib/welcome.ts`（转场触发/节流，§11.3 例外条款）、`src/App.tsx`（遮罩挂载）、`src/lib/api.ts`/`src/lib/context.ts`（redirectToLogin 写触发标记）、`src/app.css`（新增 `.zrcin-notch` 品牌切角标记，§5.4 之外的品牌图形延展，颜色仍走 token）；态势页改版 `src/views/Overview.tsx`（顶带 StanceStrip 态势条：状态 + 待派/被挡/在跑/目标进度/心跳，格子可点击跳所属页，skewX 斜切分隔；Token 面板收进「运行与投递诊断」折叠底带；页标题「概览→态势」，连带导航 label 与跨页文案，见 GraphView/Documents/Access/NewProjectDialog/ProjectSettingsCard/Approvals/lib/documents.ts/GraphPanel）。契约测试：`tests/welcome-transition.test.ts`（触发一次性 + 存储降级）、`tests/fa5-legacy-arrays-views.test.ts`（失败运行 chip 断言随结构更新）。门禁 `pnpm -s typecheck` 通过、`pnpm test` 927/927 通过。

- **裁决轮（2026-11-28，C2–C5/C7–C13/C15/C17 与 Q1–Q7）**：`packages/ui/src/{confirm-dialog,input,textarea,collapsible,index.ts,README.md}`（焦点/禁用态/11px/删 Card）、`packages/ui/src/card.tsx`（删除）、`src/app.css`（--breakpoint-3xl）、`src/components/{Page,SideNav}.tsx`（3xl + pageBodyPad）、`src/views/{Overview,Messages,ProjectState,Runs,Projects,Settings,Fleet,Access,Notifications,GraphView,Documents}.tsx` 与 `src/components/{OperatorInstructions,TokenSpendPanel}.tsx` 等 22+ 文件（间距/宽度/标题层级/destructive 标记/10px→11px/内嵌空态 12px/Settings ?tab=）；grep 验证：`text-[10px]` 与 `min-[2200px]` 在 src 零残留、视图层 `space-y-6/7` 零残留、宽度仅剩 1680/1440 两档；门禁 `pnpm -s typecheck` 通过、`pnpm test` 921/921 通过。
- **布局轮（2026-11-28）**：`src/views/GlobalShell.tsx` 的 `GLOBAL_NAV`/`PAGE_LOADERS` 互换「设置/围栏」顺序、`src/app.css:401-404` 品牌条去主色渐变；验证方式为 5174 dev server 固定 1440px 视口下亮/暗两主题截图（左上角无粉色块、字标随主题切换、导航顺序为 围栏→设置）。
- **修复轮（2026-11-28，C1/C6/C14/C16 与 §14.1 顺序 1-3）**：`src/views/Vulns.tsx`、`Rules.tsx`、`Shells.tsx`、`Assets.tsx`、`Evidence.tsx`、`Nodes.tsx`（错误-空态互斥 + aria-busy + Nodes 补 list.error）、`src/App.tsx`（Boot 对齐真实壳 + 复用 pageGutter）、`src/views/GraphView.tsx:135-139`（注释）、`src/views/Settings.tsx:281`（读取失败前缀）、`packages/ui/src/callout.tsx`、`spinner.tsx`、`packages/theme/src/{tokens.ts,index.ts,ThemeProvider.tsx,package.json,vite.config.ts,README.md}`（裁剪 + 删 globals.css/tailwind-preset.ts）、`pnpm-lock.yaml`（-54 包）；门禁 `pnpm -s typecheck` 通过、`pnpm test` 921/921 通过。
- 主题/Token：`src/app.css`（全文，含设计契约注释）、`packages/theme/src/tokens.ts`、`ThemeProvider.tsx`、`index.html:10-27`（globals.css / tailwind-preset.ts 已删除，见 git 历史）
- 组件库：`packages/ui/README.md`、`src/button.tsx`、`badge.tsx`、`chip.tsx`、`status-indicator.tsx`、`empty-state.tsx`、`spinner.tsx`、`skeleton.tsx`、`callout.tsx`、`field.tsx`、`confirm-dialog.tsx`、`card.tsx`、`index.ts`
- 壳与骨架：`src/main.tsx`、`src/App.tsx`、`src/components/Page.tsx`、`SideNav.tsx`、`TabBar.tsx`、`ConsoleRail.tsx`、`WorkspaceSidebar.tsx`、`PageSkeleton.tsx`
- 视图证据：`src/views/`（Overview:259/561、Projects:243/305/341、Settings:42/64/346/452、Fleet:589/634、Access:213、Runs:222/350/547/855、Messages:236/249、ProjectState:210、GraphView:89-185/647/909/985、Assets:120/137/146/151/332/387、Vulns:468/580/586、Rules:185/257/274/283/286、Shells:59/65/89、Nodes:243、Evidence:45/69、Reports:369、Traffic:151/206、Notifications:135、Fence:393、Knowledge:237、ExternalActions:63、Documents:219、TokenSpendPanel:161、OperatorInstructions:394、ScopeRulesCard:183/257、FocusPanel:155、RunEventStream:281、Workers:185-189/205/269、Playbooks:122/189/377、Approvals、CommanderView、ChatComposer:243）
- 图区：`src/app.css:692-1004`、`src/graph/canvas-theme.ts:19-121`、`GraphCanvas.tsx:1624,1704`
- 约定与构建：`AGENTS.md`、`README.md`、`package.json`、`pnpm-workspace.yaml`、`src/lib/navigation.ts`、`src/lib/page-title.ts`、`src/lib/access.ts`
- 4zrcin 外壳关联：commit `da64072`（前端 subtree 拆出）、`internal/web/`（bundle 内嵌）、`/api/version`（console_commit）
- 统计类证据（grep，2026-11-28）：组件使用文件数、断点用量、`text-[…px]` 1335 处、`aria-*` 覆盖、`Callout` 196 处、`EmptyState` 63 处等，均为当日全仓 grep 结果。

---

## 16. AI 编程助手执行约定

1. **开始任何 UI 任务前先读本文件**，再读 `AGENTS.md` 与 `src/app.css` 头部注释。
2. **新建组件/颜色/间距前先搜索**：`packages/ui/src/`、`src/components/`、本文 §6.1 复用表，确认没有等价物。
3. **优先复用 [已确认] 规则与公共能力**；[合法变体] 必须满足其标注的适用条件才能使用。
4. **遇到 [历史冲突] 或 [待确认] 停止猜测**：向用户/维护者报告证据位置与候选方案，不擅自统一、不取平均、不发明第三种实现。
5. **不得为单个页面新增语义重复的颜色、间距、圆角、字号或组件变体**；确需例外时说明原因与影响范围，并同步更新本文（含证据索引）。
6. **完成后按 §13 验收清单自检**：固定视口（1280px / ≥2200px / 窄容器）、暗亮双主题、键盘路径（Tab/方向键/Escape）、错误-空态互斥、`pnpm -s typecheck && pnpm -s test`。
7. 修复某项历史冲突后，更新 §14 对应条目为 [已确认] 并附新证据路径。
