import { BRAND } from '@/config/brand';
import type { Locale } from '@/lib/i18n/locales';
import { fullAddress } from '@/lib/public/format';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';

type Holder = Pick<PublicRestaurant, 'name' | 'legalName' | 'taxId' | 'addressLine' | 'postalCode' | 'city' | 'contactEmail'>;
type Facts = { holder: string; taxId: string; address: string; email: string; company: string };
/** `body`: un párrafo por línea (separadas por `\n`). */
export type LegalSection = { heading: string; body: string };

const SUBPROCESSORS: Record<Locale, string> = {
  es: 'Supabase (UE), Vercel, Resend y Cloudflare (Turnstile)',
  en: 'Supabase (EU), Vercel, Resend and Cloudflare (Turnstile)',
  ca: 'Supabase (UE), Vercel, Resend i Cloudflare (Turnstile)',
  fr: 'Supabase (UE), Vercel, Resend et Cloudflare (Turnstile)',
  de: 'Supabase (EU), Vercel, Resend und Cloudflare (Turnstile)',
  it: 'Supabase (UE), Vercel, Resend e Cloudflare (Turnstile)',
};

const lines = (...paragraphs: string[]) => paragraphs.join('\n');

/**
 * Política de privacidad de las reservas (plantilla PENDIENTE DE REVISIÓN LEGAL), en los seis idiomas, con lo que pide
 * el art. 13 del RGPD. La huella de la IP es la del límite de intentos (rate_limits, se borra a las 24 h); la
 * anonimización a los 3 años llega en el Hito 5.
 */
const TEXTS: Record<Locale, (f: Facts) => LegalSection[]> = {
  es: (f) => [
    { heading: 'Qué cubre esta política', body: 'Esta política cubre las reservas y el contacto con el restaurante a través de esta web.' },
    { heading: 'Responsable', body: `${f.holder}, con CIF/NIF ${f.taxId}, domicilio en ${f.address} y email ${f.email}.` },
    { heading: 'Encargado del tratamiento', body: `${f.company}, que presta el servicio técnico de reservas al restaurante y solo trata tus datos siguiendo las instrucciones del restaurante.` },
    {
      heading: 'Qué datos te pedimos',
      body: lines(
        'Para reservar necesitamos tu nombre, tu email y tu teléfono: sin ellos no podemos hacer la reserva. Las notas y las comunicaciones comerciales son opcionales.',
        'No escribas en las notas datos de salud (por ejemplo, alergias): coméntalos en persona con el personal del restaurante.',
      ),
    },
    {
      heading: 'Para qué usamos tus datos y con qué base legal',
      body: lines(
        'Gestionar tu reserva: confirmarla, recordártela y avisarte de cambios. Base legal: la ejecución de un contrato o la aplicación de medidas precontractuales a petición tuya (art. 6.1.b RGPD).',
        'Llevar tu historial de reservas con el restaurante (visitas, cancelaciones y ausencias) para atenderte mejor. Base legal: el interés legítimo del restaurante (art. 6.1.f RGPD).',
        'Proteger el formulario frente a abusos, con Cloudflare Turnstile y una huella cifrada de tu IP (no guardamos la IP), que se borra a las 24 horas. Base legal: el interés legítimo en la seguridad del servicio (art. 6.1.f RGPD).',
        'Enviarte comunicaciones comerciales del restaurante, solo si lo aceptas. Base legal: tu consentimiento (art. 6.1.a RGPD).',
      ),
    },
    {
      heading: 'Cuánto tiempo los conservamos',
      body: 'Los datos de tus reservas y de tu ficha de cliente se conservan mientras tengas relación con el restaurante y se anonimizan cuando pasan 3 años sin actividad. La huella de tu IP se borra a las 24 horas.',
    },
    {
      heading: 'Destinatarios y transferencias',
      body: lines(
        `No vendemos ni cedemos tus datos. Los tratan por nuestra cuenta estos subencargados: ${SUBPROCESSORS.es}.`,
        `Vercel, Resend y Cloudflare están fuera de la UE (en EE. UU.): esas transferencias se amparan en el Marco de Privacidad de Datos UE-EE. UU. o en cláusulas contractuales tipo. Puedes pedir una copia de estas garantías escribiendo a ${f.email}.`,
      ),
    },
    {
      heading: 'Tus derechos',
      body: lines(
        `Puedes pedir acceso, rectificación, supresión, oposición, limitación del tratamiento y portabilidad escribiendo a ${f.email}.`,
        `Puedes retirar tu consentimiento a las comunicaciones comerciales cuando quieras, escribiendo a ${f.email} o desde el enlace de baja que incluye cada comunicación. Retirarlo no afecta a la licitud del tratamiento anterior.`,
        'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      ),
    },
  ],
  en: (f) => [
    { heading: 'What this policy covers', body: 'This policy covers bookings and contact with the restaurant through this website.' },
    { heading: 'Controller', body: `${f.holder}, tax ID ${f.taxId}, address ${f.address}, email ${f.email}.` },
    { heading: 'Processor', body: `${f.company}, which provides the booking service to the restaurant and only processes your data on the restaurant’s instructions.` },
    {
      heading: 'What we ask you for',
      body: lines(
        'To book, we need your name, email and phone number: without them we cannot make the booking. Notes and marketing are optional.',
        'Please do not write health data in the notes (for example, allergies): discuss it in person with the restaurant staff.',
      ),
    },
    {
      heading: 'What we use your data for and on what legal basis',
      body: lines(
        'Managing your booking: confirming it, reminding you and telling you about changes. Legal basis: performance of a contract or steps taken at your request before entering into one (Art. 6(1)(b) GDPR).',
        'Keeping your booking history with the restaurant (visits, cancellations and no-shows) to serve you better. Legal basis: the restaurant’s legitimate interest (Art. 6(1)(f) GDPR).',
        'Protecting the form against abuse, with Cloudflare Turnstile and an encrypted fingerprint of your IP address (we do not store the IP address itself), which is deleted after 24 hours. Legal basis: legitimate interest in keeping the service secure (Art. 6(1)(f) GDPR).',
        'Sending you marketing from the restaurant, only if you agree. Legal basis: your consent (Art. 6(1)(a) GDPR).',
      ),
    },
    {
      heading: 'How long we keep it',
      body: 'The data from your bookings and your customer record is kept for as long as you have a relationship with the restaurant, and anonymised after 3 years without activity. The fingerprint of your IP address is deleted after 24 hours.',
    },
    {
      heading: 'Recipients and transfers',
      body: lines(
        `We do not sell or disclose your data. Our sub-processors process it on our behalf: ${SUBPROCESSORS.en}.`,
        `Vercel, Resend and Cloudflare are outside the EU (in the US): these transfers rely on the EU-US Data Privacy Framework or on standard contractual clauses. You can request a copy of these safeguards by writing to ${f.email}.`,
      ),
    },
    {
      heading: 'Your rights',
      body: lines(
        `You can request access, rectification, erasure, objection, restriction of processing and portability by writing to ${f.email}.`,
        `You can withdraw your consent to marketing at any time by writing to ${f.email} or using the unsubscribe link included in every message. Withdrawing it does not affect the lawfulness of processing before the withdrawal.`,
        'You can also complain to the Spanish Data Protection Agency (aepd.es).',
      ),
    },
  ],
  ca: (f) => [
    { heading: 'Què cobreix aquesta política', body: 'Aquesta política cobreix les reserves i el contacte amb el restaurant a través d’aquest web.' },
    { heading: 'Responsable', body: `${f.holder}, amb CIF/NIF ${f.taxId}, domicili a ${f.address} i correu ${f.email}.` },
    { heading: 'Encarregat del tractament', body: `${f.company}, que presta el servei tècnic de reserves al restaurant i només tracta les teves dades seguint les instruccions del restaurant.` },
    {
      heading: 'Quines dades et demanem',
      body: lines(
        'Per reservar necessitem el teu nom, el teu correu i el teu telèfon: sense aquestes dades no podem fer la reserva. Les notes i les comunicacions comercials són opcionals.',
        'No escriguis a les notes dades de salut (per exemple, al·lèrgies): comenta-les en persona amb el personal del restaurant.',
      ),
    },
    {
      heading: 'Per a què fem servir les teves dades i amb quina base legal',
      body: lines(
        'Gestionar la teva reserva: confirmar-la, recordar-te-la i avisar-te de canvis. Base legal: l’execució d’un contracte o l’aplicació de mesures precontractuals a petició teva (art. 6.1.b RGPD).',
        'Portar el teu historial de reserves amb el restaurant (visites, cancel·lacions i absències) per atendre’t millor. Base legal: l’interès legítim del restaurant (art. 6.1.f RGPD).',
        'Protegir el formulari d’abusos, amb Cloudflare Turnstile i una empremta xifrada de la teva IP (no desem la IP), que s’esborra al cap de 24 hores. Base legal: l’interès legítim en la seguretat del servei (art. 6.1.f RGPD).',
        'Enviar-te comunicacions comercials del restaurant, només si ho acceptes. Base legal: el teu consentiment (art. 6.1.a RGPD).',
      ),
    },
    {
      heading: 'Quant de temps les conservem',
      body: 'Les dades de les teves reserves i de la teva fitxa de client es conserven mentre tinguis relació amb el restaurant i s’anonimitzen quan passen 3 anys sense activitat. L’empremta de la teva IP s’esborra al cap de 24 hores.',
    },
    {
      heading: 'Destinataris i transferències',
      body: lines(
        `No venem ni cedim les teves dades. Les tracten per compte nostre aquests subencarregats: ${SUBPROCESSORS.ca}.`,
        `Vercel, Resend i Cloudflare són fora de la UE (als EUA): aquestes transferències s’emparen en el Marc de Privadesa de Dades UE-EUA o en clàusules contractuals tipus. Pots demanar una còpia d’aquestes garanties escrivint a ${f.email}.`,
      ),
    },
    {
      heading: 'Els teus drets',
      body: lines(
        `Pots demanar accés, rectificació, supressió, oposició, limitació del tractament i portabilitat escrivint a ${f.email}.`,
        `Pots retirar el teu consentiment a les comunicacions comercials quan vulguis, escrivint a ${f.email} o des de l’enllaç de baixa que inclou cada comunicació. Retirar-lo no afecta la licitud del tractament anterior.`,
        'També pots reclamar davant l’Agència Espanyola de Protecció de Dades (aepd.es).',
      ),
    },
  ],
  fr: (f) => [
    { heading: 'Champ d’application', body: 'Cette politique couvre les réservations et les échanges avec le restaurant via ce site.' },
    { heading: 'Responsable du traitement', body: `${f.holder}, NIF ${f.taxId}, adresse ${f.address}, e-mail ${f.email}.` },
    { heading: 'Sous-traitant', body: `${f.company}, qui fournit le service de réservation au restaurant et ne traite vos données que sur les instructions du restaurant.` },
    {
      heading: 'Données demandées',
      body: lines(
        'Pour réserver, nous avons besoin de votre nom, de votre e-mail et de votre téléphone : sans eux, la réservation est impossible. Les notes et les communications commerciales sont facultatives.',
        'N’indiquez pas de données de santé dans les notes (par exemple, des allergies) : parlez-en directement avec le personnel du restaurant.',
      ),
    },
    {
      heading: 'Finalités et bases légales',
      body: lines(
        'Gérer votre réservation : la confirmer, vous la rappeler et vous prévenir des changements. Base légale : l’exécution d’un contrat ou de mesures précontractuelles prises à votre demande (art. 6.1.b du RGPD).',
        'Tenir l’historique de vos réservations auprès du restaurant (visites, annulations et absences) pour mieux vous accueillir. Base légale : l’intérêt légitime du restaurant (art. 6.1.f du RGPD).',
        'Protéger le formulaire contre les abus, avec Cloudflare Turnstile et une empreinte chiffrée de votre adresse IP (nous ne conservons pas l’adresse IP), effacée au bout de 24 heures. Base légale : l’intérêt légitime à assurer la sécurité du service (art. 6.1.f du RGPD).',
        'Vous envoyer des communications commerciales du restaurant, seulement si vous l’acceptez. Base légale : votre consentement (art. 6.1.a du RGPD).',
      ),
    },
    {
      heading: 'Durée de conservation',
      body: 'Les données de vos réservations et de votre fiche client sont conservées tant que vous êtes en relation avec le restaurant, puis anonymisées après 3 ans sans activité. L’empreinte de votre adresse IP est effacée au bout de 24 heures.',
    },
    {
      heading: 'Destinataires et transferts',
      body: lines(
        `Nous ne vendons ni ne cédons vos données. Nos sous-traitants ultérieurs les traitent pour notre compte : ${SUBPROCESSORS.fr}.`,
        `Vercel, Resend et Cloudflare sont situés hors de l’UE (aux États-Unis) : ces transferts reposent sur le cadre de protection des données UE-États-Unis ou sur des clauses contractuelles types. Vous pouvez demander une copie de ces garanties en écrivant à ${f.email}.`,
      ),
    },
    {
      heading: 'Vos droits',
      body: lines(
        `Vous pouvez demander l’accès, la rectification, l’effacement, l’opposition, la limitation du traitement et la portabilité en écrivant à ${f.email}.`,
        `Vous pouvez retirer votre consentement aux communications commerciales à tout moment, en écrivant à ${f.email} ou via le lien de désinscription présent dans chaque message. Ce retrait ne remet pas en cause la licéité du traitement effectué auparavant.`,
        'Vous pouvez aussi saisir l’Agence espagnole de protection des données (aepd.es).',
      ),
    },
  ],
  de: (f) => [
    { heading: 'Geltungsbereich', body: 'Diese Datenschutzerklärung gilt für Reservierungen und den Kontakt mit dem Restaurant über diese Website.' },
    { heading: 'Verantwortlicher', body: `${f.holder}, Steuernummer ${f.taxId}, Anschrift ${f.address}, E-Mail ${f.email}.` },
    { heading: 'Auftragsverarbeiter', body: `${f.company}, das dem Restaurant den Reservierungsdienst bereitstellt und Ihre Daten nur nach Weisung des Restaurants verarbeitet.` },
    {
      heading: 'Erforderliche Angaben',
      body: lines(
        'Für eine Reservierung benötigen wir Ihren Namen, Ihre E-Mail-Adresse und Ihre Telefonnummer: Ohne diese Angaben ist keine Reservierung möglich. Notizen und die Einwilligung in Werbung sind freiwillig.',
        'Bitte tragen Sie in die Notizen keine Gesundheitsdaten ein (zum Beispiel Allergien): Besprechen Sie diese persönlich mit dem Personal des Restaurants.',
      ),
    },
    {
      heading: 'Zwecke und Rechtsgrundlagen',
      body: lines(
        'Verwaltung Ihrer Reservierung: Bestätigung, Erinnerung und Hinweise auf Änderungen. Rechtsgrundlage: Vertragserfüllung oder vorvertragliche Maßnahmen auf Ihre Anfrage (Art. 6 Abs. 1 lit. b DSGVO).',
        'Führung Ihrer Reservierungshistorie beim Restaurant (Besuche, Stornierungen und Nichterscheinen), um Sie besser zu betreuen. Rechtsgrundlage: berechtigtes Interesse des Restaurants (Art. 6 Abs. 1 lit. f DSGVO).',
        'Schutz des Formulars vor Missbrauch, mit Cloudflare Turnstile und einem verschlüsselten Fingerabdruck Ihrer IP-Adresse (die IP-Adresse selbst speichern wir nicht), der nach 24 Stunden gelöscht wird. Rechtsgrundlage: berechtigtes Interesse an der Sicherheit des Dienstes (Art. 6 Abs. 1 lit. f DSGVO).',
        'Die Zusendung von Werbung des Restaurants, nur mit Ihrer Einwilligung. Rechtsgrundlage: Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).',
      ),
    },
    {
      heading: 'Speicherdauer',
      body: 'Die Daten Ihrer Reservierungen und Ihres Kundenprofils werden gespeichert, solange Sie mit dem Restaurant in Verbindung stehen, und nach 3 Jahren ohne Aktivität anonymisiert. Der Fingerabdruck Ihrer IP-Adresse wird nach 24 Stunden gelöscht.',
    },
    {
      heading: 'Empfänger und Übermittlungen',
      body: lines(
        `Wir verkaufen Ihre Daten nicht und geben sie nicht weiter. Unsere Unterauftragsverarbeiter verarbeiten sie in unserem Auftrag: ${SUBPROCESSORS.de}.`,
        `Vercel, Resend und Cloudflare befinden sich außerhalb der EU (in den USA): Diese Übermittlungen stützen sich auf den EU-US-Datenschutzrahmen oder auf Standardvertragsklauseln. Eine Kopie dieser Garantien können Sie unter ${f.email} anfordern.`,
      ),
    },
    {
      heading: 'Ihre Rechte',
      body: lines(
        `Sie können unter ${f.email} Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit verlangen sowie Widerspruch einlegen.`,
        `Ihre Einwilligung in Werbung können Sie jederzeit widerrufen, indem Sie an ${f.email} schreiben oder den Abmeldelink in jeder Nachricht nutzen. Der Widerruf berührt nicht die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung.`,
        'Sie können sich auch bei der spanischen Datenschutzbehörde (aepd.es) beschweren.',
      ),
    },
  ],
  it: (f) => [
    { heading: 'Ambito', body: 'Questa informativa riguarda le prenotazioni e i contatti con il ristorante tramite questo sito.' },
    { heading: 'Titolare del trattamento', body: `${f.holder}, codice fiscale ${f.taxId}, sede in ${f.address}, email ${f.email}.` },
    { heading: 'Responsabile del trattamento', body: `${f.company}, che fornisce al ristorante il servizio di prenotazione e tratta i tuoi dati solo secondo le istruzioni del ristorante.` },
    {
      heading: 'Dati richiesti',
      body: lines(
        'Per prenotare ci servono il tuo nome, la tua email e il tuo telefono: senza questi dati non possiamo registrare la prenotazione. Le note e le comunicazioni commerciali sono facoltative.',
        'Non scrivere nelle note dati sulla salute (per esempio, allergie): parlane di persona con il personale del ristorante.',
      ),
    },
    {
      heading: 'Finalità e basi giuridiche',
      body: lines(
        'Gestire la tua prenotazione: confermarla, ricordartela e avvisarti delle modifiche. Base giuridica: l’esecuzione di un contratto o di misure precontrattuali adottate su tua richiesta (art. 6, par. 1, lett. b) GDPR).',
        'Tenere lo storico delle tue prenotazioni presso il ristorante (visite, cancellazioni e mancate presentazioni) per servirti meglio. Base giuridica: il legittimo interesse del ristorante (art. 6, par. 1, lett. f) GDPR).',
        'Proteggere il modulo dagli abusi, con Cloudflare Turnstile e un’impronta cifrata del tuo indirizzo IP (non salviamo l’indirizzo IP), che viene cancellata dopo 24 ore. Base giuridica: il legittimo interesse alla sicurezza del servizio (art. 6, par. 1, lett. f) GDPR).',
        'Inviarti comunicazioni commerciali del ristorante, solo se lo accetti. Base giuridica: il tuo consenso (art. 6, par. 1, lett. a) GDPR).',
      ),
    },
    {
      heading: 'Conservazione',
      body: 'I dati delle tue prenotazioni e della tua scheda cliente sono conservati finché hai un rapporto con il ristorante e vengono anonimizzati dopo 3 anni senza attività. L’impronta del tuo indirizzo IP viene cancellata dopo 24 ore.',
    },
    {
      heading: 'Destinatari e trasferimenti',
      body: lines(
        `Non vendiamo né cediamo i tuoi dati. Li trattano per nostro conto questi sub-responsabili: ${SUBPROCESSORS.it}.`,
        `Vercel, Resend e Cloudflare si trovano fuori dall’UE (negli USA): questi trasferimenti si basano sul Data Privacy Framework UE-USA o su clausole contrattuali tipo. Puoi chiedere una copia di queste garanzie scrivendo a ${f.email}.`,
      ),
    },
    {
      heading: 'I tuoi diritti',
      body: lines(
        `Puoi chiedere accesso, rettifica, cancellazione, opposizione, limitazione del trattamento e portabilità scrivendo a ${f.email}.`,
        `Puoi revocare il tuo consenso alle comunicazioni commerciali in qualsiasi momento, scrivendo a ${f.email} o tramite il link di disiscrizione presente in ogni comunicazione. La revoca non pregiudica la liceità del trattamento effettuato prima.`,
        'Puoi anche presentare reclamo all’Agenzia spagnola per la protezione dei dati (aepd.es).',
      ),
    },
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
