# 4zweb · 4zrcin 控制台前端

React 18 + Radix UI + Tailwind 4 + Vite 6。本仓由 4zrcin 的 `web/` 目录经
`git subtree split` 拆出，提交历史完整保留。

给编码 agent 与贡献者的约定见 `AGENTS.md`。

## 开发

```sh
pnpm install
pnpm dev          # Vite :5173，/api 代理到本机 8080 的 zrcin
pnpm typecheck && pnpm test
pnpm build        # 产物 dist/
```

## 接入外壳

- 开发态：`./bin/zrcin --web-dir ~/4zweb/dist`（外壳从目录读静态文件）。
- 生产态：产物经 `internal/web/generate` flate 压缩成 bundle 内嵌进外壳；
  外壳 gate 校验 bundle 与 dist 一致。
- 版本对齐：`/api/version` 返回 `console_hash` 与 `console_commit`。
