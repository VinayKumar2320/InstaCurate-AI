import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

function offlineServiceWorkerPlugin(): Plugin {
  return {
    name: 'instacurate-offline-sw',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;

      const shellUrls: string[] = ['/'];
      const walk = (dir: string, prefix = '') => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = `${prefix}/${entry.name}`;
          if (entry.isDirectory()) {
            walk(path.join(dir, entry.name), rel);
          } else {
            // Precache core app shell; keep optional heavy .wasm/.onnx lazy-cached on demand
            if (!rel.endsWith('.wasm') && !rel.endsWith('.onnx') && rel !== '/sw.js') {
              shellUrls.push(rel);
            }
          }
        }
      };
      walk(distDir);

      const cacheVersion = `instacurate-shell-v${Date.now()}`;
      const swSource = `
const SHELL_CACHE = ${JSON.stringify(cacheVersion)};
const RUNTIME_CACHE = 'instacurate-runtime-v1';
const PRECACHE_URLS = ${JSON.stringify(shellUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith('.wasm') || url.pathname.endsWith('.onnx')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const fresh = await fetch(event.request);
        if (fresh.ok) cache.put(event.request, fresh.clone());
        return fresh;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).catch(() => {
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return Response.error();
      });
    })
  );
});
`.trimStart();

      fs.writeFileSync(path.join(distDir, 'sw.js'), swSource, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineServiceWorkerPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          jszip: ['jszip'],
        },
      },
    },
  },
});
