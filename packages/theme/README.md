# @cyber/theme

主题系统。提供 light/dark 主题切换与 `cn()` 工具函数。

调色板不在此包：CSS 变量定义在根仓 `src/app.css`（`:root`/`.dark` + `@theme inline`
映射为 Tailwind 工具类），画布消费者监听 `zrcin:themechange` 事件后重读 CSS 变量。

## 导出

| 类别 | 符号 |
|------|------|
| 组件 | `ThemeProvider` — 主题上下文提供者 |
| Hook | `useTheme` — 获取当前主题与 isDark 状态 |
| 工具 | `cn()` — clsx + tailwind-merge 的组合工具 |
| 类型 | `Theme`, `ThemeContextValue` |

## 使用

```ts
import { ThemeProvider, useTheme, cn } from "@cyber/theme"
```

Peer dependencies: `react`, `react-dom`
