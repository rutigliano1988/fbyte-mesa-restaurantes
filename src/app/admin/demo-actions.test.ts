import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }));
vi.mock('@/lib/auth/guards', () => ({ requirePlatformAdmin: vi.fn(async () => ({ id: 'admin-1', email: 'soporte@fbyte.es' })) }));
vi.mock('@/lib/demo/storage', () => ({ demoResetDeps: vi.fn(() => ({})) }));
vi.mock('@/lib/demo/reset', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/demo/reset')>()),
  resetDemo: vi.fn(),
}));

const { revalidatePath, updateTag } = await import('next/cache');
const { requirePlatformAdmin } = await import('@/lib/auth/guards');
const { DEMO_RESET_MESSAGES, resetDemo } = await import('@/lib/demo/reset');
const { resetDemoAction } = await import('./demo-actions');

const idle = { status: 'idle' as const, message: '' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(() => {
  vi.useFakeTimers();
  // 23:30 UTC del 9 de noviembre = 00:30 del 10 en Madrid: la fecha es la de Madrid.
  vi.setSystemTime(new Date('2026-11-09T23:30:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('acción «Reiniciar la demo»', () => {
  it('reinicia con la fecha de Madrid, un id nuevo y quien pulsa; refresca la demo pública y /admin', async () => {
    vi.mocked(resetDemo).mockResolvedValueOnce({ ok: true, restaurantId: 'r-new' });
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'ok', message: DEMO_RESET_MESSAGES.ok });
    const [input] = vi.mocked(resetDemo).mock.calls[0];
    expect(input.today).toBe('2026-11-10');
    expect(input.restaurantId).toMatch(UUID);
    expect(input.adminId).toBe('admin-1');
    expect(updateTag).toHaveBeenCalledWith('public-restaurant:demo');
    expect(updateTag).toHaveBeenCalledWith('public-restaurants');
    expect(revalidatePath).toHaveBeenCalledWith('/admin');
  });

  it('DEMO_SLUG_TAKEN → lo explica y no refresca nada', async () => {
    vi.mocked(resetDemo).mockResolvedValueOnce({ ok: false, code: 'DEMO_SLUG_TAKEN' });
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'error', message: DEMO_RESET_MESSAGES.slugTaken });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('si algo lanza, mensaje genérico y log sin datos', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(resetDemo).mockRejectedValueOnce(new Error('select: 08006'));
    expect(await resetDemoAction(idle, new FormData())).toEqual({ status: 'error', message: DEMO_RESET_MESSAGES.failed });
    expect(log).toHaveBeenCalledWith('[admin.demo]', 'FAILED');
    log.mockRestore();
  });

  it('solo FByte: si el guardián corta, no se reinicia nada', async () => {
    vi.mocked(requirePlatformAdmin).mockRejectedValueOnce(new Error('NEXT_NOT_FOUND'));
    await expect(resetDemoAction(idle, new FormData())).rejects.toThrow('NEXT_NOT_FOUND');
    expect(resetDemo).not.toHaveBeenCalled();
  });
});
