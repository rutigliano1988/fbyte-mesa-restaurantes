import { expect, it } from 'vitest';
import { panelNav } from './panel-nav';

const id = '11111111-1111-1111-1111-111111111111';

it('el administrador ve Inicio, Reservas, Clientes, Estadísticas, Local, Menú, Horario y Equipo', () => {
  expect(panelNav(id, 'admin')).toEqual([
    { href: `/panel/${id}`, label: 'Inicio' },
    { href: `/panel/${id}/reservas`, label: 'Reservas' },
    { href: `/panel/${id}/clientes`, label: 'Clientes' },
    { href: `/panel/${id}/estadisticas`, label: 'Estadísticas' },
    { href: `/panel/${id}/local`, label: 'Local' },
    { href: `/panel/${id}/menu`, label: 'Menú' },
    { href: `/panel/${id}/horario`, label: 'Horario' },
    { href: `/panel/${id}/usuarios`, label: 'Equipo' },
  ]);
});

it('el encargado ve Reservas, Clientes, Estadísticas, Menú y Horario, pero no Local ni Equipo', () => {
  expect(panelNav(id, 'manager').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Estadísticas', 'Menú', 'Horario']);
});

it('sala ve Inicio, Reservas, Clientes y Menú (para marcar agotados); no ve Estadísticas', () => {
  expect(panelNav(id, 'staff').map((i) => i.label)).toEqual(['Inicio', 'Reservas', 'Clientes', 'Menú']);
});
