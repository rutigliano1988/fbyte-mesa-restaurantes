import { describe, expect, it } from 'vitest';
import {
  parseAuditRows,
  parseCsvCustomers,
  parseCustomerDetail,
  parseCustomerList,
  parseCustomerReservations,
  parseExportReservations,
  upcomingBlockers,
  type CustomerReservation,
} from './rows';

const ID = '22222222-2222-4222-8222-222222222222';

describe('filas de clientes', () => {
  it('lista de search_customers: etiquetas conocidas en su orden, fechas en ms y anonimizado', () => {
    const list = parseCustomerList({
      total: 51,
      customers: [
        {
          id: ID,
          name: 'Ana',
          phone: '+34612345678',
          email: null,
          tags: ['regular', 'oro', 'vip'],
          visits_count: 2,
          no_show_count: 0,
          last_visit_at: '2026-11-30T20:00:00+00:00',
          marketing_opt_in: true,
          anonymized_at: null,
        },
      ],
    });
    expect(list).toEqual({
      total: 51,
      customers: [
        {
          id: ID,
          name: 'Ana',
          phone: '+34612345678',
          email: null,
          tags: ['vip', 'regular'],
          visitsCount: 2,
          noShowCount: 0,
          lastVisitMs: Date.parse('2026-11-30T20:00:00Z'),
          marketingOptIn: true,
          anonymized: false,
        },
      ],
    });
    expect(() => parseCustomerList({ total: 'x', customers: [] })).toThrow();
  });

  it('ficha', () => {
    expect(
      parseCustomerDetail({
        id: ID,
        name: 'Ana',
        phone: null,
        email: 'ana@example.com',
        notes: 'Nota',
        tags: ['problem'],
        visits_count: 1,
        no_show_count: 2,
        cancel_count: 3,
        last_visit_at: null,
        marketing_opt_in: false,
        marketing_opt_in_at: null,
        anonymized_at: '2026-12-01T10:00:00+00:00',
        created_at: '2025-01-01T10:00:00+00:00',
      }),
    ).toEqual({
      id: ID,
      name: 'Ana',
      phone: null,
      email: 'ana@example.com',
      notes: 'Nota',
      tags: ['problem'],
      visitsCount: 1,
      noShowCount: 2,
      cancelCount: 3,
      lastVisitMs: null,
      marketingOptIn: false,
      marketingOptInMs: null,
      anonymizedMs: Date.parse('2026-12-01T10:00:00Z'),
      createdMs: Date.parse('2025-01-01T10:00:00Z'),
    });
  });

  it('reservas, filas del CSV, reservas del PDF y registro', () => {
    expect(parseCustomerReservations([{ id: ID, starts_at: '2026-12-24T20:00:00+00:00', party_size: 4, status: 'confirmed', source: 'online' }])).toEqual([
      { id: ID, startMs: Date.parse('2026-12-24T20:00:00Z'), partySize: 4, status: 'confirmed', source: 'online' },
    ]);
    expect(() => parseCustomerReservations([{ id: ID, starts_at: 'x', party_size: 4, status: 'confirmed', source: 'online' }])).toThrow();
    expect(
      parseCsvCustomers([
        { id: ID, name: 'Ana', email: 'ana@example.com', phone: null, marketing_opt_in_at: '2026-01-01T10:00:00+00:00', visits_count: 0, last_visit_at: null },
      ]),
    ).toEqual([{ name: 'Ana', email: 'ana@example.com', phone: null, marketingOptInMs: Date.parse('2026-01-01T10:00:00Z'), visitsCount: 0, lastVisitMs: null }]);
    expect(
      parseExportReservations([
        {
          id: ID,
          starts_at: '2026-12-24T20:00:00+00:00',
          party_size: 2,
          status: 'completed',
          source: 'phone',
          notes: null,
          internal_notes: 'Interna',
          contact_email: 'ana.trabajo@example.com',
          contact_phone: null,
          privacy_accepted_at: null,
        },
      ]),
    ).toEqual([
      {
        startsMs: Date.parse('2026-12-24T20:00:00Z'),
        partySize: 2,
        status: 'completed',
        source: 'phone',
        notes: null,
        internalNotes: 'Interna',
        contactEmail: 'ana.trabajo@example.com',
        contactPhone: null,
        privacyAcceptedMs: null,
      },
    ]);
    expect(
      parseAuditRows([{ id: ID, customer_id: null, action: 'exported_csv', actor_id: ID, rows: 3, created_at: '2026-12-02T09:00:00+00:00' }]),
    ).toEqual([{ id: ID, customerId: null, action: 'exported_csv', actorId: ID, rows: 3, createdMs: Date.parse('2026-12-02T09:00:00Z') }]);
    expect(() => parseAuditRows([{ id: ID, customer_id: null, action: 'deleted', actor_id: null, rows: null, created_at: '2026-12-02T09:00:00Z' }])).toThrow();
  });
});

describe('reservas que impiden borrar los datos', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const r = (id: string, status: CustomerReservation['status'], hours: number): CustomerReservation => ({
    id,
    startMs: now + hours * 3_600_000,
    partySize: 2,
    status,
    source: 'phone',
  });

  it('pendientes o confirmadas por delante y las de en mesa, de la más próxima a la más lejana', () => {
    const rows = [
      r('lejos', 'confirmed', 48),
      r('pasada', 'confirmed', -1),
      r('mesa', 'seated', -1),
      r('pronto', 'pending', 2),
      r('cancelada', 'cancelled_customer', 5),
      r('ahora', 'pending', 0),
    ];
    expect(upcomingBlockers(rows, now).map((x) => x.id)).toEqual(['mesa', 'pronto', 'lejos']);
    expect(upcomingBlockers([], now)).toEqual([]);
  });
});
