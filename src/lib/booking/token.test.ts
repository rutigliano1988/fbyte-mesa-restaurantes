import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { ipFingerprint, isTokenShape, manageToken, manageTokenWith, manageUrl, newBookingIdentity, tokenHash } = await import('./token');

afterEach(() => vi.unstubAllEnvs());

describe('token del enlace', () => {
  const secret = 's'.repeat(32);
  const id = '11111111-1111-4111-8111-111111111111';

  it('es determinista, de 43 caracteres base64url, y cambia con el id o con el secreto', () => {
    const token = manageTokenWith(secret, id);
    expect(token).toBe(manageTokenWith(secret, id));
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isTokenShape(token)).toBe(true);
    expect(manageTokenWith(secret, '22222222-2222-4222-8222-222222222222')).not.toBe(token);
    expect(manageTokenWith('t'.repeat(32), id)).not.toBe(token);
  });

  it('la huella son 64 hexadecimales de sha256 del token', () => {
    expect(tokenHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(tokenHash(manageTokenWith(secret, id))).toMatch(/^[0-9a-f]{64}$/);
  });

  it('con MANAGE_TOKEN_SECRET: el id nuevo trae su token y su huella', () => {
    vi.stubEnv('MANAGE_TOKEN_SECRET', secret);
    const identity = newBookingIdentity();
    expect(identity.token).toBe(manageTokenWith(secret, identity.id));
    expect(identity.tokenHash).toBe(tokenHash(identity.token));
    expect(manageToken(id)).toBe(manageTokenWith(secret, id));
  });

  it('forma del token y enlace', () => {
    expect(isTokenShape('corto')).toBe(false);
    expect(isTokenShape(`${'a'.repeat(42)}=`)).toBe(false);
    expect(isTokenShape(null)).toBe(false);
    expect(manageUrl('https://mesa.test', 'la-taberna', 'tok', 'en')).toBe('https://mesa.test/la-taberna/reserva/tok?lang=en');
  });

  it('la huella de la IP no contiene la IP y depende del secreto', () => {
    vi.stubEnv('MANAGE_TOKEN_SECRET', secret);
    const a = ipFingerprint('203.0.113.7');
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toContain('203');
    expect(ipFingerprint('203.0.113.7')).toBe(a);
    vi.stubEnv('MANAGE_TOKEN_SECRET', 'u'.repeat(32));
    expect(ipFingerprint('203.0.113.7')).not.toBe(a);
  });
});
