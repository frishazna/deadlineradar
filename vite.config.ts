import { defineConfig, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleLmsApiRequest, type ProxyReq, type ProxyRes } from './server/lmsProxy.ts'

function lmsProxyPlugin(): Plugin {
  const attachMiddleware = (middlewares: Connect.Server) => {
    middlewares.use((req, res, next) => {
      const proxyReq = req as unknown as ProxyReq
      const proxyRes = res as unknown as ProxyRes
      if (proxyReq.url && proxyReq.url.startsWith('/api/lms/')) {
        void handleLmsApiRequest(proxyReq, proxyRes).catch(() => {
          proxyRes.statusCode = 500
          proxyRes.setHeader('Content-Type', 'application/json; charset=utf-8')
          proxyRes.end(JSON.stringify({ ok: false, message: 'Kesalahan internal proxy LMS.' }))
        })
        return
      }
      next()
    })
  }

  return {
    name: 'deadlineradar-lms-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), lmsProxyPlugin()],
})
