// Descarga y comprime las fotos de la demo y escribe CREDITOS.md.
// Uso: pnpm demo:photos                      (todas: las de banco se descargan; las provisionales se pintan)
//      pnpm demo:photos --placeholder        (todas provisionales, sin red)
//      pnpm demo:photos --only plato-pulpo.webp
// En el contenedor de Claude Code, Node necesita NODE_USE_ENV_PROXY=1 para que fetch use el proxy.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PHOTO_SOURCES, type PhotoSource } from '../src/lib/demo/photo-sources';

const DIR = path.join(process.cwd(), 'src/lib/demo/assets');
const MAX_BYTES = 400 * 1024;
const QUALITIES = [74, 64, 54];
const ACCENT = '#B4442B';
const PAPER = '#F8F5EF';

const args = process.argv.slice(2);
const placeholderAll = args.includes('--placeholder');
const onlyIndex = args.indexOf('--only');
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : undefined;

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function compress(input: Buffer, maxSide: number, file: string): Promise<Buffer> {
  for (const quality of QUALITIES) {
    const out = await sharp(input)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (out.length <= MAX_BYTES) return out;
  }
  throw new Error(`${file}: no baja de 400 KB ni con calidad ${QUALITIES.at(-1)}`);
}

function logo(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <rect width="512" height="512" rx="96" fill="${ACCENT}"/>
    <text x="256" y="238" font-family="serif" font-size="92" font-weight="700" fill="${PAPER}" text-anchor="middle">Casa</text>
    <text x="256" y="338" font-family="serif" font-size="92" font-weight="700" fill="${PAPER}" text-anchor="middle">Candela</text>
  </svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 90 }).toBuffer();
}

function placeholder(label: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067">
    <text x="800" y="520" font-family="sans-serif" font-size="64" fill="${PAPER}" text-anchor="middle">${escapeXml(label)}</text>
    <text x="800" y="610" font-family="sans-serif" font-size="36" fill="${PAPER}" text-anchor="middle">Foto provisional</text>
  </svg>`;
  return sharp({ create: { width: 1600, height: 1067, channels: 3, background: ACCENT } })
    .composite([{ input: Buffer.from(svg) }])
    .webp({ quality: 74 })
    .toBuffer();
}

async function download(url: string, file: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: la descarga ha devuelto ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function build(s: PhotoSource): Promise<Buffer> {
  if (s.kind === 'generated') return logo();
  if (s.kind === 'placeholder') return placeholder(s.label);
  if (placeholderAll) return placeholder(s.file);
  return compress(await download(s.download, s.file), 1600, s.file);
}

function credits(): string {
  const rows = PHOTO_SOURCES.map((s) => {
    if (s.kind === 'stock') return `| \`${s.file}\` | ${s.bank} | ${s.author} | ${s.page} | ${s.license} |`;
    if (s.kind === 'generated') return `| \`${s.file}\` | — | FByte Solutions | — | ${s.note} |`;
    return `| \`${s.file}\` | — | — | — | Provisional: ${s.label}. Hay que cambiarla antes de publicar. |`;
  });
  return [
    '# Procedencia de las fotos de la demo',
    '',
    'Fotos del restaurante de demostración «Casa Candela». Las genera `pnpm demo:photos` a partir de',
    '`src/lib/demo/photo-sources.ts` (no edites este archivo a mano).',
    '',
    '| Archivo | Banco | Autor | Enlace | Licencia |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

const targets = PHOTO_SOURCES.filter((s) => !only || s.file === only);
if (only && targets.length === 0) {
  console.error(`No hay ninguna foto llamada ${only} en photo-sources.ts`);
  process.exit(1);
}
for (const s of targets) {
  const out = await build(s);
  await writeFile(path.join(DIR, s.file), out);
  console.log(`✔ ${s.file} (${Math.round(out.length / 1024)} KB)`);
}
await writeFile(path.join(DIR, 'CREDITOS.md'), credits());
console.log('✔ CREDITOS.md');
