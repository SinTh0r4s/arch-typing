import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Serves the file given on the command line. It is read on every request, so a browser reload shows changes. */
function serveDocument(path: string | undefined): Plugin {
    return {
        name: 'arch-typing-document',
        configureServer(server) {
            server.middlewares.use('/api/document', (_request, response) => {
                if (!path) {
                    response.statusCode = 204;
                    response.end();
                } else if (!existsSync(path)) {
                    response.statusCode = 404;
                    response.end(`File not found: ${path}`);
                } else {
                    response.setHeader('Content-Type', 'application/json');
                    response.setHeader('X-Document-Name', encodeURIComponent(path));
                    response.end(readFileSync(path));
                }
            });
        },
    };
}

export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [react(), serveDocument(process.env['ARCH_TYPING_DOCUMENT'])],
    resolve: {
        // Use the schema sources, so the visualizer starts without building the other packages first.
        alias: { '@arch-typing/schema': fileURLToPath(new URL('../schema/src/index.ts', import.meta.url)) },
    },
    build: { chunkSizeWarningLimit: 3000 },
});
