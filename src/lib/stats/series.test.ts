import { describe, expect, it } from 'vitest';
import { sampleStats } from './fixtures';
import { coversByDay, coversByService, coversBySource, coversByWeekday } from './series';

describe('series de los gráficos', () => {
  it('por día: el día de la semana y la fecha, con dd/mm en el eje', () => {
    expect(coversByDay(sampleStats().byDay)).toEqual([
      { label: 'Lunes 07/12/2026', shortLabel: '07/12', value: 12 },
      { label: 'Martes 08/12/2026', shortLabel: '08/12', value: 10 },
      { label: 'Miércoles 09/12/2026', shortLabel: '09/12', value: 18 },
    ]);
  });

  it('por día de la semana: de lunes a domingo', () => {
    const rows = coversByWeekday(sampleStats().byWeekday);
    expect(rows.map((r) => r.shortLabel)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']);
    expect(rows[2]).toEqual({ label: 'Miércoles', shortLabel: 'Mié', value: 18 });
  });

  it('por servicio: «Fuera de horario» al final solo si hubo comensales fuera; los nombres largos, cortados en el eje', () => {
    const s = sampleStats();
    expect(coversByService(s.byService, s.totals.outside)).toEqual([
      { label: 'Comida', shortLabel: 'Comida', value: 16 },
      { label: 'Cena', shortLabel: 'Cena', value: 22 },
      { label: 'Fuera de horario', shortLabel: 'Fuera de hor.', value: 2 },
    ]);
    expect(coversByService([{ name: 'Cena de Nochebuena', reservations: 1, covers: 4, openServices: 1, occupancy: 0.5 }], { reservations: 0, covers: 0 })).toEqual([
      { label: 'Cena de Nochebuena', shortLabel: 'Cena de Noc…', value: 4 },
    ]);
  });

  it('por origen: Online, Teléfono y Walk-in', () => {
    expect(coversBySource(sampleStats().bySource)).toEqual([
      { label: 'Online', shortLabel: 'Online', value: 20 },
      { label: 'Teléfono', shortLabel: 'Teléfono', value: 12 },
      { label: 'Walk-in', shortLabel: 'Walk-in', value: 8 },
    ]);
  });
});
