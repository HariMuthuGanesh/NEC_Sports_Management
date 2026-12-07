import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5175,
    strictPort: true,
    allowedHosts: [
      'customable-donald-bigwigged.ngrok-free.dev',
      '.e2b.app', // sandbox live preview hosts
      // Or use true to allow all tunnel hostnames:
      // allowedHosts: true
    ]
  }
})
