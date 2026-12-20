import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Port 5173 is fixed because the backend's CORS settings allow it.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
})
