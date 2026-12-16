import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../dist/apps/faith-giving-ui/', import.meta.url);
const entry = await readFile(new URL('index.html', root), 'utf8');
await mkdir(new URL('admin/', root), { recursive: true });
// Keep the same hashed Angular assets and /give/ base, without the donor checkout script.
await writeFile(
  new URL('admin/index.html', root),
  entry.replace(
    /<script[^>]*src="https:\/\/js\.stripe\.com\/[^"]*"[^>]*><\/script>/g,
    ''
  )
);
