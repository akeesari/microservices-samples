import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // With `npm run dev`, forward the app's API calls to the store's API gateway
    // (chapter 15), so the app calls /api/... on its own origin, as it does in the store.
    proxy: {
      '/api/': 'http://localhost:8080',
    },
  },
})
