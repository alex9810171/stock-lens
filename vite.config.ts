import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { localService } from './scripts/local-service.ts'

export default defineConfig({
  // 相對路徑，之後放在 GitHub Pages 的子目錄也能運作
  base: './',
  plugins: [react(), localService()],
  server: {
    // 這些資料夾只放資料，背景下載時不斷變動，不需要監看
    watch: { ignored: ['**/history/**', '**/local/**', '**/data/**', '**/dist/**'] },
  },
})
