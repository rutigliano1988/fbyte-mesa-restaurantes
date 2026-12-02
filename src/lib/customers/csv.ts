import { formatPhoneDisplay } from '@/lib/reservations/phone';
import { dateInZone } from './format';

/** Un cliente con consentimiento comercial, tal como sale en el CSV. */
export type CsvCustomer = {
  name: string;
  email: string | null;
  phone: string | null;
  marketingOptInMs: number | null;
  visitsCount: number;
  lastVisitMs: number | null;
};

export const CSV_HEADER = ['Nombre', 'Email', 'Teléfono', 'Fecha del consentimiento', 'Visitas', 'Última visita'] as const;

const BOM = '﻿';
const SEPARATOR = ';';
const LINE_END = '\r\n';

/**
 * Un campo del CSV. Si empieza por =, +, - o @ (o por tabulador o retorno de carro), lleva delante un apóstrofo para
 * que Excel no lo ejecute como fórmula; si lleva separador, comillas o saltos de línea, va entre comillas.
 */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV para Excel en castellano: UTF-8 con BOM, separado por punto y coma, fechas dd/mm/aaaa en la zona del
 * restaurante y teléfonos como se ven en el panel (los extranjeros, con su prefijo, también protegidos).
 */
export function customersCsv(rows: readonly CsvCustomer[], timeZone: string): string {
  const lines = [CSV_HEADER.join(SEPARATOR)];
  for (const r of rows) {
    lines.push(
      [
        r.name,
        r.email ?? '',
        r.phone ? formatPhoneDisplay(r.phone) : '',
        r.marketingOptInMs === null ? '' : dateInZone(r.marketingOptInMs, timeZone),
        String(r.visitsCount),
        r.lastVisitMs === null ? '' : dateInZone(r.lastVisitMs, timeZone),
      ]
        .map(csvField)
        .join(SEPARATOR),
    );
  }
  return BOM + lines.join(LINE_END) + LINE_END;
}

/** clientes-<slug>-<AAAA-MM-DD>.csv (la fecha, en la zona del restaurante y con guiones: un archivo no admite «/»). */
export function csvFileName(slug: string, isoDate: string): string {
  return `clientes-${slug}-${isoDate}.csv`;
}
