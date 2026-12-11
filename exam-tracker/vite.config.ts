import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves this app at https://cherit007.github.io/Projects/exam-tracker/
const pagesBase = process.env.GITHUB_PAGES === 'true' ? '/Projects/exam-tracker/' : '/'

const buildId = `${(process.env.GITHUB_SHA || 'local').slice(0, 7)} · ${new Date()
  .toISOString()
  .slice(0, 16)}Z`

// https://vite.dev/config/
export default defineConfig({
  base: pagesBase,
  define: {
    __EXAMPULSE_BUILD__: JSON.stringify(buildId),
  },
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
})
