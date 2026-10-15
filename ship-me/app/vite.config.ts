import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Production builds get a Content-Security-Policy. The API server is configurable at runtime
 * (Settings → Server), so connect-src stays open to any http(s)/ws(s) origin. Dev builds skip
 * it because Vite injects inline scripts for hot reload.
 */
const csp = (): Plugin => ({
  name: 'shipme-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' http: https: ws: wss:" />`
    )
})

export default defineConfig({
  // Relative asset paths so the same build loads from Electron's file:// and Capacitor's WebView.
  base: './',
  plugins: [react(), csp()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:4000', ws: true }
    }
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800
  }
})
