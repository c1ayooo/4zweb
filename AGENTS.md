# 4zweb · 编码约定

## 这个仓是什么

4zrcin 的控制台前端。外壳仓 `make web` 在这里 `pnpm install --frozen-lockfile && pnpm build`，产物经 `go generate ./internal/web` 压缩成 `internal/web/bundle` 内嵌进 `zrcin`，外壳 gate 校验 bundle 与 `dist/` 一致。

## 动手前必读

- `README.md` — 开发命令与接入外壳的方式。
- `packages/ui/README.md` — `@cyber/ui` 组件清单；写界面前先看有什么可复用。
- `packages/theme/README.md` — `@cyber/theme` 的令牌、`cn()` 与主题导出面。
- `src/app.css` 头部注释 — 本仓的设计契约（色彩预算、语义色只作判定、文字只走 ink 层级）。

## 硬规则

- 门禁：`pnpm -s typecheck`、`pnpm -s test`（Node 内置 `node:test`，跑 `tests/*.test.ts`），见 `package.json` 的 `scripts`。
- 新页面/组件先用 `@cyber/ui` 已有组件，不重造。颜色只走令牌工具类（`text-ink-*`、`bg-surface-*` 等，经 `src/app.css` 的 `@theme` 映射到 CSS 变量），不写死颜色类。
- 保存设置的请求体形状以服务端为准：每张产品卡只发自己的字段（`traffic_capture_write`、`node_proxy_write`、`guardrail_decision_write`、`jev_write`），省略的字段服务端保留，回读以刷新后的投影为准。新卡片照 `src/components/TrafficCaptureCard.tsx` 的 `persist()` 写。
- 测试把组件真渲染出来断言：`ssrLoadModule` 加载 + `renderToStaticMarkup` 渲染，照 `tests/node-deploy.test.ts`。

## 取向

界面做减法：删掉多余的标语、说明文字和次要标签；删完就看不懂，说明布局有问题，重新设计布局，不要靠加文字补救。改界面要同时照顾三样：用的人、写代码的人、读代码的 AI。

## 交付纪律

提交前 `pnpm -s typecheck` 与 `pnpm -s test` 都要过；测试总数写进提交说明；不改行为的时候不改断言。
