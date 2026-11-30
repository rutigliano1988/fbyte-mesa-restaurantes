import type { Metadata } from 'next';
import { BookingSettingsForm } from '@/components/reservations/BookingSettingsForm';
import { ReservationsNav } from '@/components/reservations/ReservationsNav';
import { NewTableForm, NewZoneForm, TableEditor, ZoneEditor } from '@/components/reservations/TableSettings';
import { SectionCard } from '@/components/ui/SectionCard';
import { requirePanelAccess } from '@/lib/auth/guards';
import { compareTablesForDisplay } from '@/lib/reservations/availability';
import { dbError } from '@/lib/db-errors';
import { BOOKING_LIMITS } from '@/lib/reservations/codes';
import { getBookingConfig } from '@/lib/reservations/data';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Ajustes de reservas' };

export default async function BookingSettingsPage({ params }: { params: Promise<{ restaurantId: string }> }) {
  const { restaurantId } = await params;
  const ctx = await requirePanelAccess(restaurantId, 'settings.booking');
  const config = await getBookingConfig(restaurantId);
  const supabase = await createClient();
  const { data: restaurant, error: contactError } = await supabase.from('restaurants').select('contact_email').eq('id', restaurantId).maybeSingle();
  // undefined = no se ha podido leer (el formulario enseña un texto neutro); null = el local no tiene email.
  let contactEmail: string | null | undefined;
  if (contactError) dbError('bookingSettingsPage', contactError);
  else contactEmail = (restaurant as { contact_email: string | null } | null)?.contact_email ?? null;
  const readOnly = ctx.readOnly;
  const tables = [...config.tables].sort(compareTablesForDisplay);

  return (
    <div className="flex flex-col gap-6">
      <ReservationsNav restaurantId={restaurantId} current="ajustes" canConfigure />
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">Ajustes de reservas</h1>
        <p className="mt-1 text-muted">Tus zonas y mesas, cuánto dura una reserva, la reserva online y los avisos por email. El horario está en «Horario».</p>
      </header>

      <SectionCard id="zonas" title="Zonas" intro={`Sala, terraza, reservado… Como mucho ${BOOKING_LIMITS.zones}. Se ordenan de menor a mayor.`}>
        {config.zones.length === 0 ? (
          <p className="text-sm text-muted">Aún no tienes zonas. Si creas una mesa sin zona, la pondremos en «Sala».</p>
        ) : (
          <ul>
            {config.zones.map((z) => (
              <ZoneEditor key={z.id} restaurantId={restaurantId} zone={z} tableCount={tables.filter((t) => t.zoneId === z.id).length} readOnly={readOnly} />
            ))}
          </ul>
        )}
        {!readOnly && config.zones.length < BOOKING_LIMITS.zones && <NewZoneForm restaurantId={restaurantId} />}
      </SectionCard>

      <SectionCard
        id="mesas"
        title="Mesas"
        intro={`Como mucho ${BOOKING_LIMITS.tables}. Una mesa con reservas por delante no se borra: desactívala y no saldrá para reservas nuevas.`}
      >
        {tables.length === 0 ? (
          <p className="text-sm text-muted">Aún no tienes mesas. Crea la primera aquí abajo.</p>
        ) : (
          <ul>
            {tables.map((t) => (
              <TableEditor key={t.id} restaurantId={restaurantId} zones={config.zones} table={t} readOnly={readOnly} />
            ))}
          </ul>
        )}
        {!readOnly && tables.length < BOOKING_LIMITS.tables && <NewTableForm restaurantId={restaurantId} zones={config.zones} />}
      </SectionCard>

      <SectionCard id="duracion" title="Duración, reserva online y avisos">
        <BookingSettingsForm restaurantId={restaurantId} settings={config.settings} contactEmail={contactEmail} readOnly={readOnly} />
      </SectionCard>
    </div>
  );
}
