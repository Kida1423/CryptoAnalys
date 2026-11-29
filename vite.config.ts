import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const yahooHeaders = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
}

const proxyConfig = {
  '/api/binance': {
    target: 'https://data-api.binance.vision',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/binance/, ''),
  },
  '/api/yahoo': {
    target: 'https://query1.finance.yahoo.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path: string) => path.replace(/^\/api\/yahoo/, ''),
    headers: yahooHeaders,
  },
}

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: proxyConfig,
  },
  preview: {
    proxy: proxyConfig,
  },
})
