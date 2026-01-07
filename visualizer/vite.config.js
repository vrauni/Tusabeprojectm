import { defineConfig } from 'vite';

export default defineConfig({
    base: './', // Essential for Electron (file:// protocol)
    server: {
        port: 3000,
        // Use middleware to ensure headers are applied
        middlewareMode: false,
        headers: {
            // Required for SharedArrayBuffer (needed by FFmpeg.wasm)
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'require-corp'
        }
    },
    plugins: [
        {
            name: 'configure-response-headers',
            configureServer: (server) => {
                server.middlewares.use((_req, res, next) => {
                    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
                    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
                    next();
                });
            }
        }
    ],
    build: {
        outDir: 'dist',
        assetsDir: 'assets',
        emptyOutDir: true
    }
});
