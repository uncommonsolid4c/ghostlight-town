import { defineConfig } from 'vite';
// Relative base so the build can be served from any sub-path. The live API sends no CORS headers, so in
// development it is reached through this proxy; on Milo's own site /api/town is already the same origin.
const live = { target: 'https://milo.4167360.xyz', changeOrigin: true };
const proxy = { '/api/town': live, '/ghostlight-town/gazette': live };
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1500 }, server: { proxy }, preview: { proxy } });
