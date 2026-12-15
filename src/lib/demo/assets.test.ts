import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { demoAssetFiles } from './generate';
import { PHOTO_SOURCES } from './photo-sources';

const DIR = path.join(process.cwd(), 'src/lib/demo/assets');
const MAX_BYTES = 400 * 1024;

describe('fotos de la demo', () => {
  it('están todas las de la lista, en WebP y con menos de 400 KB (y no sobra ninguna)', () => {
    const files = demoAssetFiles();
    for (const file of files) {
      const full = path.join(DIR, file);
      const head = readFileSync(full).subarray(0, 12);
      expect(head.subarray(0, 4).toString('ascii'), file).toBe('RIFF');
      expect(head.subarray(8, 12).toString('ascii'), file).toBe('WEBP');
      expect(statSync(full).size, file).toBeLessThanOrEqual(MAX_BYTES);
    }
    const onDisk = readdirSync(DIR).filter((f) => f.endsWith('.webp'));
    expect(onDisk.sort()).toEqual([...files].sort());
  });

  it('cada foto tiene una sola entrada de procedencia', () => {
    expect(PHOTO_SOURCES.map((s) => s.file).sort()).toEqual([...demoAssetFiles()].sort());
    for (const s of PHOTO_SOURCES) {
      if (s.kind !== 'stock') continue;
      expect(s.page, s.file).toMatch(/^https:\/\/(unsplash\.com|www\.pexels\.com)\//);
      expect(s.download, s.file).toMatch(/^https:\/\/(images\.unsplash\.com|images\.pexels\.com)\//);
      expect(s.author.trim(), s.file).not.toBe('');
    }
  });

  it('CREDITOS.md nombra cada foto con su autor y su enlace', () => {
    const credits = readFileSync(path.join(DIR, 'CREDITOS.md'), 'utf8');
    for (const s of PHOTO_SOURCES) {
      expect(credits, s.file).toContain(`\`${s.file}\``);
      if (s.kind === 'stock') {
        expect(credits, s.file).toContain(s.author);
        expect(credits, s.file).toContain(s.page);
      }
    }
  });
});
