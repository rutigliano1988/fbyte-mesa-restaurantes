import type { DataExportInput } from './data-document';

/** Cliente de ejemplo para las pruebas del PDF de sus datos. */
export const SAMPLE_EXPORT: DataExportInput = {
  restaurant: { name: 'La Taberna de Pepe', legalName: 'Taberna Pepe SL', timeZone: 'Europe/Madrid' },
  customer: {
    name: 'Ana Núñez',
    phone: '+34612345678',
    email: 'ana@example.com',
    tags: ['vip', 'regular'],
    notes: 'Prefiere la mesa del fondo.\nCelíaca: avisar a cocina.',
    visitsCount: 3,
    noShowCount: 1,
    cancelCount: 0,
    lastVisitMs: Date.parse('2026-10-24T20:00:00Z'),
    createdMs: Date.parse('2025-01-15T11:00:00Z'),
    marketingOptIn: true,
    marketingOptInMs: Date.parse('2025-01-15T11:00:00Z'),
  },
  reservations: [
    {
      startsMs: Date.parse('2025-01-20T20:00:00Z'),
      partySize: 2,
      status: 'completed',
      source: 'online',
      notes: 'Cumpleaños',
      internalNotes: 'Tarta a las 22:30',
      contactEmail: 'ana.trabajo@example.com',
      contactPhone: '+34699111222',
      privacyAcceptedMs: Date.parse('2025-01-15T11:00:00Z'),
    },
    {
      startsMs: Date.parse('2026-10-24T20:00:00Z'),
      partySize: 1,
      status: 'no_show',
      source: 'phone',
      notes: null,
      internalNotes: null,
      contactEmail: null,
      contactPhone: '+34612345678',
      privacyAcceptedMs: null,
    },
  ],
  generatedMs: Date.parse('2026-12-02T09:15:00Z'),
};
