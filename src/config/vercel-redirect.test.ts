import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Redirect = { source: string; has: { type: string; value: string }[]; destination: string; permanent: boolean };
const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as { redirects: Redirect[] };

describe('vercel.json: la dirección antigua lleva a mesa.fbytesolutions.com', () => {
  it('una sola redirección permanente (308), con la misma ruta', () => {
    expect(config.redirects).toHaveLength(1);
    const [r] = config.redirects;
    expect(r.source).toBe('/:path*');
    expect(r.destination).toBe('https://mesa.fbytesolutions.com/:path*');
    expect(r.permanent).toBe(true);
  });

  it('solo para fbyte-mesa-restaurantes.vercel.app: ni las vistas previas ni la dirección nueva', () => {
    const [r] = config.redirects;
    expect(r.has).toHaveLength(1);
    expect(r.has[0].type).toBe('host');
    const host = new RegExp(`^${r.has[0].value}$`);
    expect(host.test('fbyte-mesa-restaurantes.vercel.app')).toBe(true);
    for (const other of [
      'mesa.fbytesolutions.com',
      'fbyte-mesa-restaurantes-git-hito-6a-rutigliano1988s-projects.vercel.app',
      'fbyte-mesa-restaurantes-cihelgzyy-rutigliano1988s-projects.vercel.app',
      'fbyte-mesa-restaurantesXvercel.app',
    ]) {
      expect(host.test(other), other).toBe(false);
    }
  });
});
