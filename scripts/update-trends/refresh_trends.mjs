import fs from 'node:fs';
import path from 'node:path';

const catalogPath = path.resolve(process.cwd(), 'apps/web/public/data/trends.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const today = new Date().toISOString().slice(0, 10);

async function checkUrlReachable(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    return res.ok || res.status === 405;
  } catch {
    return false;
  }
}

async function main() {
  let updatedCount = 0;
  for (const trend of catalog.trends) {
    if (!trend.trendId || !trend.name || !trend.sourceUrl) {
      throw new Error(`Invalid trend record: ${JSON.stringify(trend)}`);
    }
    const ok = await checkUrlReachable(trend.sourceUrl);
    if (ok) {
      trend.lastVerificationDate = today;
      updatedCount++;
    }
  }
  catalog.catalogUpdatedAt = today;
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`Verified ${updatedCount}/${catalog.trends.length} trend sources on ${today}.`);
}

main();
