import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3005,
      // Dev en http : http://localhost est deja un contexte securise (camera du scanner comprise), et un front https
      // appelant l'API locale en http est « cross-site » (schemeful same-site) : le cookie de session Lax n'est pas envoye.
      proxy: {
        '/api': {
          target: env.VITE_API_BASE_URL || 'https://api.lidshopping.com/lid',
          changeOrigin: true,
          secure: false,
        },
      },
    },
    build: {
      outDir: 'dist',
      target: 'es2020',
      minify: 'esbuild',
      cssMinify: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'ui-vendor': ['framer-motion', 'lucide-react'],
            'firebase-vendor': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage'],
            'map-vendor': ['leaflet'],
          },
        },
      },
      chunkSizeWarningLimit: 800,
    },
  }
})
