import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // 相對路徑，之後放在 GitHub Pages 的子目錄也能運作
  base: './',
  plugins: [react()],
})
