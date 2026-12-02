import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mapDbError } from '@/lib/db-errors';

vi.mock('server-only', () => ({}));
const R = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';

const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(
  async () => ({ data: null, error: null }),
);
vi.mock('./run', () => ({
  runPanelAction: vi.fn(async (_r: string, _p: string, fn: (supabase: unknown, ctx: unknown) => unknown) => fn({ rpc }, {})),
}));

const { runPanelAction } = await import('./run');
const { anonymizeCustomer, revokeMarketing, updateCustomer } = await import('./customers');

function form(values: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
}

const customerForm = { restaurantId: R, customerId: C, name: ' Ana ', phone: '612345678', email: 'ANA@example.com', notes: 'Hola\r\nadiós', tags: ['vip'] };

beforeEach(() => {
  rpc.mockClear();
  vi.mocked(runPanelAction).mockClear();
});

it('permisos: editar y quitar el consentimiento con customers.view; borrar, con customers.delete; nada en la web pública', async () => {
  await updateCustomer({}, form(customerForm));
  await revokeMarketing(R, C);
  await anonymizeCustomer(R, C);
  expect(vi.mocked(runPanelAction).mock.calls.map((c) => [c[0], c[1], c[3]])).toEqual([
    [R, 'customers.view', { publicData: false }],
    [R, 'customers.view', { publicData: false }],
    [R, 'customers.delete', { publicData: false }],
  ]);
});

describe('updateCustomer', () => {
  it('manda los datos normalizados a update_customer', async () => {
    expect(await updateCustomer({}, form(customerForm))).toEqual({ success: 'Cambios guardados.' });
    expect(rpc).toHaveBeenCalledWith('update_customer', {
      p_customer_id: C,
      p_name: 'Ana',
      p_phone: '+34612345678',
      p_email: 'ana@example.com',
      p_notes: 'Hola\nadiós',
      p_tags: ['vip'],
    });
  });

  it('con errores de campo no llama a la BD; con un id raro, tampoco', async () => {
    expect(await updateCustomer({}, form({ ...customerForm, name: '', email: 'x' }))).toEqual({
      fieldErrors: { name: 'Escribe su nombre.', email: 'Ese email no parece correcto.' },
    });
    expect(await updateCustomer({}, form({ ...customerForm, customerId: 'no' }))).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('teléfono o email de otra ficha: el error va junto al campo', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'DUPLICATE_PHONE' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ fieldErrors: { phone: 'Ya hay otro cliente con ese teléfono.' } });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'DUPLICATE_EMAIL' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ fieldErrors: { email: 'Ya hay otro cliente con ese email.' } });
  });

  it('un error inesperado: texto genérico y registro sin datos del cliente', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection reset' } });
    expect(await updateCustomer({}, form(customerForm))).toEqual({ error: mapDbError(undefined) });
    expect(log).toHaveBeenCalledWith('[clientes.updateCustomer]', 'connection reset');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Ana|612345678|example\.com/);
    log.mockRestore();
  });
});

describe('revokeMarketing y anonymizeCustomer', () => {
  it('llaman a su función con el id del cliente', async () => {
    expect(await revokeMarketing(R, C)).toEqual({ success: 'Consentimiento quitado. Ya no saldrá en la exportación de clientes.' });
    expect(rpc).toHaveBeenLastCalledWith('revoke_customer_marketing', { p_customer_id: C });
    expect(await anonymizeCustomer(R, C)).toEqual({ success: 'Datos borrados. Sus reservas se quedan, sin datos personales, para tus estadísticas.' });
    expect(rpc).toHaveBeenLastCalledWith('anonymize_customer', { p_customer_id: C });
  });

  it('con reservas por delante o ya anonimizada: el texto de la BD', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'HAS_UPCOMING_RESERVATIONS' } });
    expect(await anonymizeCustomer(R, C)).toEqual({ error: 'Este cliente tiene reservas por delante. Cancélalas antes de borrar sus datos.' });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'CUSTOMER_ANONYMIZED' } });
    expect(await revokeMarketing(R, C)).toEqual({ error: 'Los datos de este cliente ya están borrados.' });
  });

  it('un id que no es un uuid no llega a la BD', async () => {
    expect(await revokeMarketing(R, 'x')).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(await anonymizeCustomer(R, '')).toEqual({ error: mapDbError('INVALID_INPUT') });
    expect(rpc).not.toHaveBeenCalled();
  });
});
