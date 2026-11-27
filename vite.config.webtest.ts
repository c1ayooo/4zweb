import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

// 前端测试环境专用配置：/api 代理到一次性的测试控制台（127.0.0.1:18080，
// 独立数据目录），不碰本机 8080 上的真实实例。用法：
//   pnpm vite --config vite.config.webtest.ts
export default mergeConfig(
  base,
  defineConfig({
    plugins: [
      {
        // 深链接 fallback：生产里控制台对 /g/ 与 /p/<id>/ 直接返回 SPA 首页
        // （资源走 /static/），dev 也照做，否则 base=/static/ 之外的路径全是 404。
        // /api 例外——它要留给下面的 proxy。
        name: 'webtest-spa-deeplink',
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            const path = (req.url || '').split('?')[0]
            const isDeepLink =
              path === '/g' ||
              path.startsWith('/g/') ||
              (path.startsWith('/p/') && !path.includes('/api/'))
            if (isDeepLink) req.url = '/static/'
            next()
          })
        },
      },
    ],
    server: {
      proxy: {
        '/api': 'http://127.0.0.1:18080',
        // 登录页由 Go 控制台服务端渲染（SPA 未登录时整页跳 /login），dev 下同样代理
        '/login': 'http://127.0.0.1:18080',
        '^/p/[^/]+/api': 'http://127.0.0.1:18080',
      },
    },
  }),
)
