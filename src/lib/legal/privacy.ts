import { BRAND } from '@/config/brand';
import type { Locale } from '@/lib/i18n/locales';
import { fullAddress } from '@/lib/public/format';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

type Holder = Pick<PublicRestaurant, 'name' | 'legalName' | 'taxId' | 'addressLine' | 'postalCode' | 'city' | 'contactEmail'>;
type Facts = { holder: string; taxId: string; address: string; email: string; company: string };
export type LegalSection = { heading: string; body: string };

const SUBPROCESSORS = 'Supabase (UE), Vercel, Resend, Cloudflare Turnstile';

/** Política de privacidad de las reservas (plantilla PENDIENTE DE REVISIÓN LEGAL), en los seis idiomas. */
const TEXTS: Record<Locale, (f: Facts) => LegalSection[]> = {
  es: (f) => [
    { heading: 'Responsable', body: `${f.holder}, con CIF/NIF ${f.taxId}, domicilio en ${f.address} y email ${f.email}.` },
    { heading: 'Encargado del tratamiento', body: `${f.company}, que presta el servicio técnico de reservas al restaurante y solo trata tus datos siguiendo sus instrucciones.` },
    { heading: 'Para qué usamos tus datos', body: 'Para gestionar tu reserva (confirmarla, recordártela y avisarte de cambios) y, solo si lo aceptas, para enviarte comunicaciones comerciales del restaurante.' },
    { heading: 'Base legal', body: 'La aplicación de medidas precontractuales a petición tuya (la reserva) y tu consentimiento (las comunicaciones comerciales, que puedes retirar cuando quieras).' },
    { heading: 'Cuánto tiempo', body: 'Mientras sea necesario para tu reserva. Si pasan 3 años sin actividad, tus datos se anonimizan.' },
    { heading: 'Destinatarios', body: `No cedemos tus datos a terceros. Los tratan, como subencargados, ${SUBPROCESSORS}. Las transferencias fuera de la UE se amparan en cláusulas contractuales tipo o en el Marco de Privacidad de Datos UE-EE. UU.` },
    { heading: 'Tus derechos', body: `Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a ${f.email}. Si crees que no hemos atendido bien tu solicitud, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).` },
  ],
  en: (f) => [
    { heading: 'Controller', body: `${f.holder}, tax ID ${f.taxId}, address ${f.address}, email ${f.email}.` },
    { heading: 'Processor', body: `${f.company}, which provides the booking service to the restaurant and only processes your data on its instructions.` },
    { heading: 'What we use your data for', body: 'To manage your booking (confirming it, reminding you and telling you about changes) and, only if you agree, to send you marketing from the restaurant.' },
    { heading: 'Legal basis', body: 'Taking steps at your request before a contract (the booking) and your consent (marketing, which you can withdraw at any time).' },
    { heading: 'How long', body: 'As long as needed for your booking. After 3 years without activity, your data is anonymised.' },
    { heading: 'Recipients', body: `We do not share your data with third parties. It is processed, as sub-processors, by ${SUBPROCESSORS}. Transfers outside the EU rely on standard contractual clauses or the EU-US Data Privacy Framework.` },
    { heading: 'Your rights', body: `You can request access, rectification, erasure, objection, restriction and portability by writing to ${f.email}. You can also complain to the Spanish Data Protection Agency (aepd.es).` },
  ],
  ca: (f) => [
    { heading: 'Responsable', body: `${f.holder}, amb CIF/NIF ${f.taxId}, domicili a ${f.address} i correu ${f.email}.` },
    { heading: 'Encarregat del tractament', body: `${f.company}, que presta el servei tècnic de reserves al restaurant i només tracta les teves dades seguint-ne les instruccions.` },
    { heading: 'Per a què fem servir les teves dades', body: 'Per gestionar la teva reserva (confirmar-la, recordar-te-la i avisar-te de canvis) i, només si ho acceptes, per enviar-te comunicacions comercials del restaurant.' },
    { heading: 'Base legal', body: 'L’aplicació de mesures precontractuals a petició teva (la reserva) i el teu consentiment (les comunicacions comercials, que pots retirar quan vulguis).' },
    { heading: 'Quant de temps', body: 'Mentre calgui per a la teva reserva. Si passen 3 anys sense activitat, les teves dades s’anonimitzen.' },
    { heading: 'Destinataris', body: `No cedim les teves dades a tercers. Les tracten, com a subencarregats, ${SUBPROCESSORS}. Les transferències fora de la UE s’emparen en clàusules contractuals tipus o en el Marc de Privadesa de Dades UE-EUA.` },
    { heading: 'Els teus drets', body: `Pots demanar accés, rectificació, supressió, oposició, limitació i portabilitat escrivint a ${f.email}. També pots reclamar davant l’Agència Espanyola de Protecció de Dades (aepd.es).` },
  ],
  fr: (f) => [
    { heading: 'Responsable du traitement', body: `${f.holder}, NIF ${f.taxId}, adresse ${f.address}, e-mail ${f.email}.` },
    { heading: 'Sous-traitant', body: `${f.company}, qui fournit le service de réservation au restaurant et ne traite vos données que sur ses instructions.` },
    { heading: 'Finalités', body: 'Gérer votre réservation (la confirmer, vous la rappeler et vous prévenir des changements) et, seulement si vous l’acceptez, vous envoyer des communications commerciales du restaurant.' },
    { heading: 'Base légale', body: 'L’exécution de mesures précontractuelles à votre demande (la réservation) et votre consentement (les communications commerciales, que vous pouvez retirer à tout moment).' },
    { heading: 'Durée de conservation', body: 'Le temps nécessaire à votre réservation. Après 3 ans sans activité, vos données sont anonymisées.' },
    { heading: 'Destinataires', body: `Nous ne cédons pas vos données à des tiers. Elles sont traitées, en tant que sous-traitants ultérieurs, par ${SUBPROCESSORS}. Les transferts hors de l’UE reposent sur des clauses contractuelles types ou sur le cadre de protection des données UE-États-Unis.` },
    { heading: 'Vos droits', body: `Vous pouvez demander l’accès, la rectification, l’effacement, l’opposition, la limitation et la portabilité en écrivant à ${f.email}. Vous pouvez aussi saisir l’Agence espagnole de protection des données (aepd.es).` },
  ],
  de: (f) => [
    { heading: 'Verantwortlicher', body: `${f.holder}, Steuernummer ${f.taxId}, Anschrift ${f.address}, E-Mail ${f.email}.` },
    { heading: 'Auftragsverarbeiter', body: `${f.company}, das dem Restaurant den Reservierungsdienst bereitstellt und Ihre Daten nur nach dessen Weisung verarbeitet.` },
    { heading: 'Zwecke', body: 'Verwaltung Ihrer Reservierung (Bestätigung, Erinnerung und Hinweise auf Änderungen) und, nur mit Ihrer Einwilligung, Werbung des Restaurants.' },
    { heading: 'Rechtsgrundlage', body: 'Vorvertragliche Maßnahmen auf Ihre Anfrage (die Reservierung) und Ihre Einwilligung (Werbung, jederzeit widerrufbar).' },
    { heading: 'Speicherdauer', body: 'So lange, wie es für Ihre Reservierung nötig ist. Nach 3 Jahren ohne Aktivität werden Ihre Daten anonymisiert.' },
    { heading: 'Empfänger', body: `Wir geben Ihre Daten nicht an Dritte weiter. Als Unterauftragsverarbeiter verarbeiten sie ${SUBPROCESSORS}. Übermittlungen außerhalb der EU stützen sich auf Standardvertragsklauseln oder das EU-US Data Privacy Framework.` },
    { heading: 'Ihre Rechte', body: `Sie können Auskunft, Berichtigung, Löschung, Widerspruch, Einschränkung und Datenübertragbarkeit unter ${f.email} verlangen. Sie können sich auch bei der spanischen Datenschutzbehörde (aepd.es) beschweren.` },
  ],
  it: (f) => [
    { heading: 'Titolare del trattamento', body: `${f.holder}, codice fiscale ${f.taxId}, sede in ${f.address}, email ${f.email}.` },
    { heading: 'Responsabile del trattamento', body: `${f.company}, che fornisce al ristorante il servizio di prenotazione e tratta i tuoi dati solo secondo le sue istruzioni.` },
    { heading: 'Finalità', body: 'Gestire la tua prenotazione (confermarla, ricordartela e avvisarti delle modifiche) e, solo se lo accetti, inviarti comunicazioni commerciali del ristorante.' },
    { heading: 'Base giuridica', body: 'L’esecuzione di misure precontrattuali su tua richiesta (la prenotazione) e il tuo consenso (le comunicazioni commerciali, revocabile in qualsiasi momento).' },
    { heading: 'Conservazione', body: 'Per il tempo necessario alla tua prenotazione. Dopo 3 anni senza attività, i tuoi dati vengono anonimizzati.' },
    { heading: 'Destinatari', body: `Non cediamo i tuoi dati a terzi. Li trattano, come sub-responsabili, ${SUBPROCESSORS}. I trasferimenti fuori dall’UE si basano su clausole contrattuali tipo o sul Data Privacy Framework UE-USA.` },
    { heading: 'I tuoi diritti', body: `Puoi chiedere accesso, rettifica, cancellazione, opposizione, limitazione e portabilità scrivendo a ${f.email}. Puoi anche presentare reclamo all’Agenzia spagnola per la protezione dei dati (aepd.es).` },
  ],
};

export function privacySections(r: Holder, locale: Locale): LegalSection[] {
  return TEXTS[locale]({
    holder: r.legalName ?? r.name,
    taxId: r.taxId ?? '—',
    address: fullAddress(r) ?? '—',
    email: r.contactEmail ?? '—',
    company: BRAND.company,
  });
}
