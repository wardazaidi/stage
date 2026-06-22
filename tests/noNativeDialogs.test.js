import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SCAN_ROOTS = [
  join(import.meta.dirname, '..', 'src'),
  join(import.meta.dirname, '..', 'js'),
];
const FORBIDDEN = /\bwindow\.(prompt|confirm|alert)\s*\(/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(jsx?|tsx?)$/.test(name)) out.push(p);
  }
  return out;
}

describe('noNativeDialogs', () => {
  it('interdit window.prompt / confirm / alert dans src/ et js/', () => {
    const hits = [];
    for (const root of SCAN_ROOTS) {
      for (const file of walk(root)) {
        const text = readFileSync(file, 'utf8');
        const lines = text.split(/\r?\n/);
        lines.forEach((line, i) => {
          if (FORBIDDEN.test(line) && !line.trim().startsWith('*') && !line.includes('interdit') && !line.includes('console.log')) {
            hits.push(`${file.replace(/\\/g, '/')}:${i + 1}: ${line.trim()}`);
          }
        });
      }
    }
    expect(hits).toEqual([]);
  });
});
