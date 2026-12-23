import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [react()],
    worker: {
        format: 'es'
    },
    build: {
        rollupOptions: {
            output: {
                manualChunks: {
                    maplibre: ['maplibre-gl']
                }
            }
        }
    },
    server: {
        host: true,
        port: 3000,
        proxy: {
            '/api': {
                target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000',
                changeOrigin: true
            }
        }
    }
});
