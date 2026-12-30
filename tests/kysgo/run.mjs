import { readdirSync } from 'node:fs';
import { summary } from './env.mjs';
const dir = new URL('.', import.meta.url);
for (const f of readdirSync(dir).filter((n) => n.endsWith('.test.mjs')).sort()) { const m = await import(new URL(f, dir)); await m.default(); }
process.exit(summary() ? 1 : 0);
