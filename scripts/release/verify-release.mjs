import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'apps/web/dist');
if (!fs.existsSync(distDir)) {
  throw new Error('apps/web/dist not found — run pnpm build first.');
}

let shellBytes = 0;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else {
      const sz = fs.statSync(full).size;
      if (sz > 25 * 1024 * 1024) {
        throw new Error(`File ${full} (${sz} bytes) exceeds Cloudflare Pages 25 MiB per-file limit.`);
      }
      if (!full.endsWith('.wasm') && !full.endsWith('.onnx')) {
        shellBytes += sz;
      }
    }
  }
}
walk(distDir);

const registry = JSON.parse(fs.readFileSync('models/registry/registry.json', 'utf8'));
for (const m of registry) {
  const modelFile = path.join('apps/web/public', m.downloadUrl);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(modelFile)).digest('hex');
  if (hash !== m.sha256) {
    throw new Error(`SHA-256 mismatch for ${m.modelId}: expected ${m.sha256}, got ${hash}`);
  }
}

console.log(`Release checks passed. Uncompressed PWA shell: ${(shellBytes / 1024).toFixed(1)} KB; verified ${registry.length} model checksum(s).`);
