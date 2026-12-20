import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev server on a fixed port, http://localhost:5173.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
})
