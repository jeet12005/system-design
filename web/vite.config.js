import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './', // GitHub Pages serves the site from /<repo>/
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 }, // every lesson ships in the bundle
  server: { fs: { allow: ['..'] } },
})
