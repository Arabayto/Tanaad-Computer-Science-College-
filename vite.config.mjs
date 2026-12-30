import { defineConfig } from 'vite'

export default defineConfig({
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'backend/TanaadCollege.Api/wwwroot/ui',
    lib: {
      entry: 'frontend/main.tsx',
      name: 'CollegeUI',
      formats: ['iife'],
      fileName: () => 'college.js',
      cssFileName: 'college',
    },
  },
})
