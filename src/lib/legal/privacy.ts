import { BRAND } from '@/config/brand';
import type { Locale } from '@/lib/i18n/locales';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';
import { legalHolder } from './holder';

type Holder = Pick<PublicRestaurant, 'name' | 'legalName' | 'taxId' | 'addressLine' | 'postalCode' | 'city' | 'contactEmail' | 'phone' | 'isDemo'>;
/** `taxLabel` null = la etiqueta de cada idioma para el CIF/NIF español. */
type Facts = { holder: string; taxLabel: string | null; taxId: string; address: string; email: string; company: string };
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
 * el art. 13 del RGPD. La huella de la IP es la del límite de intentos (rate_limits: la tarea
 * horaria borra las ventanas de 23 h o más, así que ninguna dura más de 24 h); la anonimización a los 3 años la hace la
 * tarea diaria (Hito 5A) y el restaurante puede descargar y borrar los datos de un cliente desde su panel. Sin enlace
 * de baja: la app aún no envía comunicaciones comerciales.
 */
const TEXTS: Record<Locale, (f: Facts) => LegalSection[]> = {
  es: (f) => [
    { heading: 'Qué cubre esta política', body: 'Esta política cubre las reservas, la visita a la carta y el contacto con el restaurante a través de esta web.' },
    { heading: 'Responsable', body: `${f.holder}, con ${f.taxLabel ?? 'CIF/NIF'} ${f.taxId}, domicilio en ${f.address} y email ${f.email}.` },
    { heading: 'Encargado del tratamiento', body: `${f.company}, que presta el servicio técnico de reservas al restaurante y solo trata tus datos siguiendo las instrucciones del restaurante.` },
    {
      heading: 'Qué datos te pedimos',
      body: lines(
        'Para reservar necesitamos tu nombre, tu email y tu teléfono: sin ellos no podemos hacer la reserva. El campo «Notas» y las comunicaciones comerciales son opcionales.',
        'No escribas datos de salud en «Notas» (por ejemplo, alergias): coméntalos en persona con el personal del restaurante.',
      ),
    },
    {
      heading: 'Para qué usamos tus datos y con qué base legal',
      body: lines(
        'Gestionar tu reserva: confirmarla, recordártela y avisarte de cambios. Base legal: la ejecución de un contrato o la aplicación de medidas precontractuales a petición tuya (art. 6.1.b RGPD).',
        'Llevar tu historial de reservas con el restaurante (visitas, cancelaciones y ausencias) para atenderte mejor. Base legal: el interés legítimo del restaurante (art. 6.1.f RGPD).',
        'Proteger el formulario frente a abusos: Cloudflare Turnstile comprueba tu navegador y tu IP, y en nuestra base de datos solo guardamos una huella de tu IP de la que no se puede sacar la IP y que se borra en un plazo máximo de 24 horas. Nuestro proveedor de alojamiento (Vercel) guarda la IP en sus registros técnicos durante unos días. Base legal: el interés legítimo en la seguridad del servicio (art. 6.1.f RGPD).',
        'Contar las visitas a la carta sin cookies y evitar abusos: al abrir la carta calculamos una huella de tu IP de la que no se puede sacar la IP y que se borra en un plazo máximo de 24 horas. Base legal: el interés legítimo en medir el uso de la carta y en la seguridad del servicio (art. 6.1.f RGPD).',
        'Enviarte comunicaciones comerciales del restaurante, solo si lo aceptas. Base legal: tu consentimiento (art. 6.1.a RGPD).',
        'No tomamos decisiones automatizadas sobre ti.',
      ),
    },
    {
      heading: 'Cuánto tiempo los conservamos',
      body: 'Los datos de tus reservas y de tu ficha de cliente se conservan mientras tengas relación con el restaurante y se anonimizan cuando pasan 3 años sin actividad. La huella de tu IP se borra en un plazo máximo de 24 horas.',
    },
    {
      heading: 'Destinatarios y transferencias',
      body: lines(
        `No vendemos ni cedemos tus datos. Los tratan por nuestra cuenta estos subencargados: ${SUBPROCESSORS.es}. Supabase guarda los datos en la UE (Fráncfort).`,
        `Vercel, Resend y Cloudflare son empresas de EE. UU.: los datos que tratan pueden transferirse a ese país, con la garantía del Marco de Privacidad de Datos UE-EE. UU. o de cláusulas contractuales tipo. Puedes pedir una copia de estas garantías escribiendo a ${f.email}.`,
      ),
    },
    {
      heading: 'Tus derechos',
      body: lines(
        `Puedes pedir acceso, rectificación, supresión, limitación del tratamiento y portabilidad escribiendo a ${f.email}.`,
        'El restaurante puede entregarte una copia de tus datos y borrarlos: tus reservas se quedan, sin datos personales, para sus estadísticas.',
        `Puedes oponerte en cualquier momento a que tratemos tus datos para tu historial y para proteger el formulario escribiendo a ${f.email}.`,
        `Puedes retirar tu consentimiento a las comunicaciones comerciales cuando quieras escribiendo a ${f.email}. Retirarlo no afecta a la licitud del tratamiento anterior.`,
        'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      ),
    },
  ],
  en: (f) => [
    { heading: 'What this policy covers', body: 'This policy covers bookings, visits to the menu and contact with the restaurant through this website.' },
    { heading: 'Controller', body: `${f.holder}, ${f.taxLabel ?? 'tax ID'} ${f.taxId}, address ${f.address}, email ${f.email}.` },
    { heading: 'Processor', body: `${f.company}, which provides the booking service to the restaurant and only processes your data on the restaurant’s instructions.` },
    {
      heading: 'What we ask you for',
      body: lines(
        'To book, we need your name, email and phone number: without them we cannot make the booking. Notes and agreeing to marketing are optional.',
        'Do not write health data (for example, allergies) in “Notes”: please tell the restaurant staff in person instead.',
      ),
    },
    {
      heading: 'What we use your data for and on what legal basis',
      body: lines(
        'Managing your booking: confirming it, reminding you and telling you about changes. Legal basis: performance of a contract or steps taken at your request before entering into one (Art. 6(1)(b) GDPR).',
        'Keeping your booking history with the restaurant (visits, cancellations and no-shows) to serve you better. Legal basis: the restaurant’s legitimate interest (Art. 6(1)(f) GDPR).',
        'Protecting the form against abuse: Cloudflare Turnstile checks your browser and your IP address, and in our database we only store a fingerprint of your IP address, from which the IP address cannot be recovered and which is deleted within 24 hours at the latest. Our hosting provider (Vercel) records the IP address in its technical logs for a few days. Legal basis: legitimate interest in keeping the service secure (Art. 6(1)(f) GDPR).',
        'Counting visits to the menu without cookies and preventing abuse: when you open the menu we calculate a fingerprint of your IP address, from which the IP address cannot be recovered and which is deleted within 24 hours at the latest. Legal basis: legitimate interest in measuring menu use and in keeping the service secure (Art. 6(1)(f) GDPR).',
        'Sending you marketing from the restaurant, only if you agree. Legal basis: your consent (Art. 6(1)(a) GDPR).',
        'We do not make automated decisions about you.',
      ),
    },
    {
      heading: 'How long we keep it',
      body: 'The data from your bookings and your customer record is kept for as long as you have a relationship with the restaurant, and anonymised after 3 years without activity. The fingerprint of your IP address is deleted within 24 hours at the latest.',
    },
    {
      heading: 'Recipients and transfers',
      body: lines(
        `We do not sell or disclose your data. Our sub-processors process it on our behalf: ${SUBPROCESSORS.en}. Supabase stores the data in the EU (Frankfurt).`,
        `Vercel, Resend and Cloudflare are US companies: the data they process may be transferred to the US, with the safeguard of the EU-US Data Privacy Framework or standard contractual clauses. You can request a copy of these safeguards by writing to ${f.email}.`,
      ),
    },
    {
      heading: 'Your rights',
      body: lines(
        `You can request access, rectification, erasure, restriction of processing and portability by writing to ${f.email}.`,
        'The restaurant can give you a copy of your data and erase it: your bookings are kept, without personal data, for its statistics.',
        `You can object at any time to our processing of your data for your booking history and to protect the form by writing to ${f.email}.`,
        `You can withdraw your consent to marketing at any time by writing to ${f.email}. Withdrawing it does not affect the lawfulness of processing before the withdrawal.`,
        'You can also complain to the Spanish Data Protection Agency (aepd.es).',
      ),
    },
  ],
  ca: (f) => [
    { heading: 'Què cobreix aquesta política', body: 'Aquesta política cobreix les reserves, la visita a la carta i el contacte amb el restaurant a través d’aquest web.' },
    { heading: 'Responsable', body: `${f.holder}, amb ${f.taxLabel ?? 'CIF/NIF'} ${f.taxId}, domicili a ${f.address} i correu ${f.email}.` },
    { heading: 'Encarregat del tractament', body: `${f.company}, que presta el servei tècnic de reserves al restaurant i només tracta les teves dades seguint les instruccions del restaurant.` },
    {
      heading: 'Quines dades et demanem',
      body: lines(
        'Per reservar necessitem el teu nom, el teu correu i el teu telèfon: sense aquestes dades no podem fer la reserva. El camp «Notes» i les comunicacions comercials són opcionals.',
        'No escriguis dades de salut a «Notes» (per exemple, al·lèrgies): comenta-les en persona amb el personal del restaurant.',
      ),
    },
    {
      heading: 'Per a què fem servir les teves dades i amb quina base legal',
      body: lines(
        'Gestionar la teva reserva: confirmar-la, recordar-te-la i avisar-te de canvis. Base legal: l’execució d’un contracte o l’aplicació de mesures precontractuals a petició teva (art. 6.1.b RGPD).',
        'Portar el teu historial de reserves amb el restaurant (visites, cancel·lacions i absències) per atendre’t millor. Base legal: l’interès legítim del restaurant (art. 6.1.f RGPD).',
        'Protegir el formulari d’abusos: Cloudflare Turnstile comprova el teu navegador i la teva IP, i a la nostra base de dades només desem una empremta de la teva IP de la qual no es pot obtenir la IP i que s’esborra en un termini màxim de 24 hores. El nostre proveïdor d’allotjament (Vercel) desa la IP als seus registres tècnics durant uns dies. Base legal: l’interès legítim en la seguretat del servei (art. 6.1.f RGPD).',
        'Comptar les visites a la carta sense cookies i evitar abusos: en obrir la carta calculem una empremta de la teva IP de la qual no es pot obtenir la IP i que s’esborra en un termini màxim de 24 hores. Base legal: l’interès legítim a mesurar l’ús de la carta i en la seguretat del servei (art. 6.1.f RGPD).',
        'Enviar-te comunicacions comercials del restaurant, només si ho acceptes. Base legal: el teu consentiment (art. 6.1.a RGPD).',
        'No prenem decisions automatitzades sobre tu.',
      ),
    },
    {
      heading: 'Quant de temps les conservem',
      body: 'Les dades de les teves reserves i de la teva fitxa de client es conserven mentre tinguis relació amb el restaurant i s’anonimitzen quan passen 3 anys sense activitat. L’empremta de la teva IP s’esborra en un termini màxim de 24 hores.',
    },
    {
      heading: 'Destinataris i transferències',
      body: lines(
        `No venem ni cedim les teves dades. Les tracten per compte nostre aquests subencarregats: ${SUBPROCESSORS.ca}. Supabase desa les dades a la UE (Frankfurt).`,
        `Vercel, Resend i Cloudflare són empreses dels EUA: les dades que tracten es poden transferir a aquest país, amb la garantia del Marc de Privadesa de Dades UE-EUA o de clàusules contractuals tipus. Pots demanar una còpia d’aquestes garanties escrivint a ${f.email}.`,
      ),
    },
    {
      heading: 'Els teus drets',
      body: lines(
        `Pots demanar accés, rectificació, supressió, limitació del tractament i portabilitat escrivint a ${f.email}.`,
        'El restaurant et pot lliurar una còpia de les teves dades i esborrar-les: les teves reserves es conserven, sense dades personals, per a les seves estadístiques.',
        `Pots oposar-te en qualsevol moment al fet que tractem les teves dades per al teu historial i per protegir el formulari escrivint a ${f.email}.`,
        `Pots retirar el teu consentiment a les comunicacions comercials quan vulguis escrivint a ${f.email}. Retirar-lo no afecta la licitud del tractament anterior.`,
        'També pots reclamar davant l’Agència Espanyola de Protecció de Dades (aepd.es).',
      ),
    },
  ],
  fr: (f) => [
    { heading: 'Champ d’application', body: 'Cette politique couvre les réservations, la consultation de la carte et les échanges avec le restaurant via ce site.' },
    { heading: 'Responsable du traitement', body: `${f.holder}, ${f.taxLabel ?? 'NIF'} ${f.taxId}, adresse ${f.address}, e-mail ${f.email}.` },
    { heading: 'Sous-traitant', body: `${f.company}, qui fournit le service de réservation au restaurant et ne traite vos données que sur les instructions du restaurant.` },
    {
      heading: 'Données demandées',
      body: lines(
        'Pour réserver, nous avons besoin de votre nom, de votre e-mail et de votre numéro de téléphone : sans eux, la réservation est impossible. Le champ « Remarques » et les communications commerciales sont facultatifs.',
        'N’indiquez pas de données de santé dans « Remarques » (par exemple, des allergies) : parlez-en de vive voix avec le personnel du restaurant.',
      ),
    },
    {
      heading: 'Finalités et bases légales',
      body: lines(
        'Gérer votre réservation : la confirmer, vous la rappeler et vous prévenir des changements. Base légale : l’exécution d’un contrat ou de mesures précontractuelles prises à votre demande (art. 6.1.b du RGPD).',
        'Tenir l’historique de vos réservations auprès du restaurant (visites, annulations et absences) pour mieux vous accueillir. Base légale : l’intérêt légitime du restaurant (art. 6.1.f du RGPD).',
        'Protéger le formulaire contre les abus : Cloudflare Turnstile vérifie votre navigateur et votre adresse IP, et notre base de données ne conserve qu’une empreinte de votre adresse IP, qui ne permet pas de retrouver l’adresse IP et qui est effacée dans un délai maximal de 24 heures. Notre hébergeur (Vercel) enregistre l’adresse IP dans ses journaux techniques pendant quelques jours. Base légale : l’intérêt légitime à assurer la sécurité du service (art. 6.1.f du RGPD).',
        'Compter les visites de la carte sans cookies et éviter les abus : à l’ouverture de la carte, nous calculons une empreinte de votre adresse IP, qui ne permet pas de retrouver l’adresse IP et qui est effacée dans un délai maximal de 24 heures. Base légale : l’intérêt légitime à mesurer l’usage de la carte et à assurer la sécurité du service (art. 6.1.f du RGPD).',
        'Vous envoyer des communications commerciales du restaurant, seulement si vous l’acceptez. Base légale : votre consentement (art. 6.1.a du RGPD).',
        'Nous ne prenons aucune décision automatisée vous concernant.',
      ),
    },
    {
      heading: 'Durée de conservation',
      body: 'Les données de vos réservations et de votre fiche client sont conservées tant que vous êtes en relation avec le restaurant, puis anonymisées après 3 ans sans activité. L’empreinte de votre adresse IP est effacée dans un délai maximal de 24 heures.',
    },
    {
      heading: 'Destinataires et transferts',
      body: lines(
        `Nous ne vendons ni ne cédons vos données. Nos sous-traitants ultérieurs les traitent pour notre compte : ${SUBPROCESSORS.fr}. Supabase stocke les données dans l’UE (Francfort).`,
        `Vercel, Resend et Cloudflare sont des entreprises américaines : les données qu’elles traitent peuvent être transférées aux États-Unis, avec la garantie du cadre de protection des données UE-États-Unis ou de clauses contractuelles types. Vous pouvez demander une copie de ces garanties en écrivant à ${f.email}.`,
      ),
    },
    {
      heading: 'Vos droits',
      body: lines(
        `Vous pouvez demander l’accès, la rectification, l’effacement, la limitation du traitement et la portabilité en écrivant à ${f.email}.`,
        'Le restaurant peut vous remettre une copie de vos données et les effacer : vos réservations sont conservées, sans données personnelles, pour ses statistiques.',
        `Vous pouvez vous opposer à tout moment à ce que nous traitions vos données pour votre historique et pour protéger le formulaire en écrivant à ${f.email}.`,
        `Vous pouvez retirer votre consentement aux communications commerciales à tout moment en écrivant à ${f.email}. Ce retrait ne remet pas en cause la licéité du traitement effectué auparavant.`,
        'Vous pouvez aussi saisir l’Agence espagnole de protection des données (aepd.es).',
      ),
    },
  ],
  de: (f) => [
    { heading: 'Geltungsbereich', body: 'Diese Datenschutzerklärung gilt für Reservierungen, den Besuch der Speisekarte und den Kontakt mit dem Restaurant über diese Website.' },
    { heading: 'Verantwortlicher', body: `${f.holder}, ${f.taxLabel ?? 'Steuernummer'} ${f.taxId}, Anschrift ${f.address}, E-Mail ${f.email}.` },
    { heading: 'Auftragsverarbeiter', body: `${f.company}, das dem Restaurant den Reservierungsdienst bereitstellt und Ihre Daten nur nach Weisung des Restaurants verarbeitet.` },
    {
      heading: 'Erforderliche Angaben',
      body: lines(
        'Für eine Reservierung benötigen wir Ihren Namen, Ihre E-Mail-Adresse und Ihre Telefonnummer: Ohne diese Angaben ist keine Reservierung möglich. Das Feld „Anmerkungen“ und die Einwilligung in Werbung sind freiwillig.',
        'Bitte tragen Sie unter „Anmerkungen“ keine Gesundheitsdaten ein (zum Beispiel Allergien): Besprechen Sie diese persönlich mit dem Personal des Restaurants.',
      ),
    },
    {
      heading: 'Zwecke und Rechtsgrundlagen',
      body: lines(
        'Verwaltung Ihrer Reservierung: Bestätigung, Erinnerung und Hinweise auf Änderungen. Rechtsgrundlage: Vertragserfüllung oder vorvertragliche Maßnahmen auf Ihre Anfrage (Art. 6 Abs. 1 lit. b DSGVO).',
        'Führung Ihrer Reservierungshistorie beim Restaurant (Besuche, Stornierungen und Nichterscheinen), um Sie besser zu betreuen. Rechtsgrundlage: berechtigtes Interesse des Restaurants (Art. 6 Abs. 1 lit. f DSGVO).',
        'Schutz des Formulars vor Missbrauch: Cloudflare Turnstile prüft Ihren Browser und Ihre IP-Adresse, und in unserer Datenbank speichern wir nur einen Fingerabdruck Ihrer IP-Adresse, aus dem sich die IP-Adresse nicht ermitteln lässt und der spätestens nach 24 Stunden gelöscht wird. Unser Hosting-Anbieter (Vercel) protokolliert die IP-Adresse einige Tage lang in seinen technischen Logs. Rechtsgrundlage: berechtigtes Interesse an der Sicherheit des Dienstes (Art. 6 Abs. 1 lit. f DSGVO).',
        'Besuche der Speisekarte ohne Cookies zählen und Missbrauch verhindern: Beim Öffnen der Speisekarte berechnen wir einen Fingerabdruck Ihrer IP-Adresse, aus dem sich die IP-Adresse nicht ermitteln lässt und der spätestens nach 24 Stunden gelöscht wird. Rechtsgrundlage: berechtigtes Interesse an der Messung der Nutzung der Speisekarte und an der Sicherheit des Dienstes (Art. 6 Abs. 1 lit. f DSGVO).',
        'Zusendung von Werbung des Restaurants, nur mit Ihrer Einwilligung. Rechtsgrundlage: Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).',
        'Wir treffen keine automatisierten Entscheidungen über Sie.',
      ),
    },
    {
      heading: 'Speicherdauer',
      body: 'Die Daten Ihrer Reservierungen und Ihres Kundendatensatzes werden gespeichert, solange Sie mit dem Restaurant in Verbindung stehen, und nach 3 Jahren ohne Aktivität anonymisiert. Der Fingerabdruck Ihrer IP-Adresse wird spätestens nach 24 Stunden gelöscht.',
    },
    {
      heading: 'Empfänger und Übermittlungen',
      body: lines(
        `Wir verkaufen Ihre Daten nicht und geben sie nicht weiter. Unsere Unterauftragsverarbeiter verarbeiten sie in unserem Auftrag: ${SUBPROCESSORS.de}. Supabase speichert die Daten in der EU (Frankfurt).`,
        `Vercel, Resend und Cloudflare sind US-Unternehmen: Die Daten, die sie verarbeiten, können in die USA übermittelt werden, abgesichert durch den EU-US-Datenschutzrahmen oder durch Standardvertragsklauseln. Eine Kopie dieser Garantien können Sie unter ${f.email} anfordern.`,
      ),
    },
    {
      heading: 'Ihre Rechte',
      body: lines(
        `Sie können unter ${f.email} Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit verlangen.`,
        'Das Restaurant kann Ihnen eine Kopie Ihrer Daten aushändigen und sie löschen: Ihre Reservierungen bleiben ohne personenbezogene Daten für seine Statistiken erhalten.',
        `Gegen die Verarbeitung Ihrer Daten für Ihre Reservierungshistorie und zum Schutz des Formulars können Sie jederzeit unter ${f.email} Widerspruch einlegen.`,
        `Ihre Einwilligung in Werbung können Sie jederzeit widerrufen, indem Sie an ${f.email} schreiben. Der Widerruf berührt nicht die Rechtmäßigkeit der bis dahin erfolgten Verarbeitung.`,
        'Sie können sich auch bei der spanischen Datenschutzbehörde (aepd.es) beschweren.',
      ),
    },
  ],
  it: (f) => [
    { heading: 'Ambito', body: 'Questa informativa riguarda le prenotazioni, la visita al menu e i contatti con il ristorante tramite questo sito.' },
    { heading: 'Titolare del trattamento', body: `${f.holder}, ${f.taxLabel ?? 'codice fiscale'} ${f.taxId}, sede in ${f.address}, email ${f.email}.` },
    { heading: 'Responsabile del trattamento', body: `${f.company}, che fornisce al ristorante il servizio di prenotazione e tratta i tuoi dati solo secondo le istruzioni del ristorante.` },
    {
      heading: 'Dati richiesti',
      body: lines(
        'Per prenotare ci servono il tuo nome, la tua email e il tuo numero di telefono: senza questi dati non possiamo registrare la prenotazione. Il campo «Note» e le comunicazioni commerciali sono facoltativi.',
        'Non scrivere in «Note» dati relativi alla salute (per esempio, allergie): parlane di persona con il personale del ristorante.',
      ),
    },
    {
      heading: 'Finalità e basi giuridiche',
      body: lines(
        'Gestire la tua prenotazione: confermarla, ricordartela e avvisarti delle modifiche. Base giuridica: l’esecuzione di un contratto o di misure precontrattuali adottate su tua richiesta (art. 6, par. 1, lett. b) GDPR).',
        'Tenere lo storico delle tue prenotazioni presso il ristorante (visite, cancellazioni e mancate presentazioni) per servirti meglio. Base giuridica: il legittimo interesse del ristorante (art. 6, par. 1, lett. f) GDPR).',
        'Proteggere il modulo dagli abusi: Cloudflare Turnstile verifica il tuo browser e il tuo indirizzo IP, e nel nostro database salviamo solo un’impronta del tuo indirizzo IP, da cui non è possibile ricavare l’indirizzo IP e che viene cancellata entro 24 ore al massimo. Il nostro fornitore di hosting (Vercel) registra l’indirizzo IP nei suoi log tecnici per alcuni giorni. Base giuridica: il legittimo interesse alla sicurezza del servizio (art. 6, par. 1, lett. f) GDPR).',
        'Contare le visite al menu senza cookie e prevenire gli abusi: all’apertura del menu calcoliamo un’impronta del tuo indirizzo IP, da cui non è possibile ricavare l’indirizzo IP e che viene cancellata entro 24 ore al massimo. Base giuridica: il legittimo interesse a misurare l’uso del menu e alla sicurezza del servizio (art. 6, par. 1, lett. f) GDPR).',
        'Inviarti comunicazioni commerciali del ristorante, solo se lo accetti. Base giuridica: il tuo consenso (art. 6, par. 1, lett. a) GDPR).',
        'Non prendiamo decisioni automatizzate che ti riguardano.',
      ),
    },
    {
      heading: 'Conservazione',
      body: 'I dati delle tue prenotazioni e della tua scheda cliente sono conservati finché hai un rapporto con il ristorante e vengono anonimizzati dopo 3 anni senza attività. L’impronta del tuo indirizzo IP viene cancellata entro 24 ore al massimo.',
    },
    {
      heading: 'Destinatari e trasferimenti',
      body: lines(
        `Non vendiamo né cediamo i tuoi dati. Li trattano per nostro conto questi sub-responsabili: ${SUBPROCESSORS.it}. Supabase conserva i dati nell’UE (Francoforte).`,
        `Vercel, Resend e Cloudflare sono aziende statunitensi: i dati che trattano possono essere trasferiti negli USA, con la garanzia del Data Privacy Framework UE-USA o di clausole contrattuali tipo. Puoi chiedere una copia di queste garanzie scrivendo a ${f.email}.`,
      ),
    },
    {
      heading: 'I tuoi diritti',
      body: lines(
        `Puoi chiedere accesso, rettifica, cancellazione, limitazione del trattamento e portabilità scrivendo a ${f.email}.`,
        'Il ristorante può consegnarti una copia dei tuoi dati e cancellarli: le tue prenotazioni vengono conservate, senza dati personali, per le sue statistiche.',
        `Puoi opporti in qualsiasi momento al trattamento dei tuoi dati per il tuo storico e per proteggere il modulo scrivendo a ${f.email}.`,
        `Puoi revocare il tuo consenso alle comunicazioni commerciali in qualsiasi momento scrivendo a ${f.email}. La revoca non pregiudica la liceità del trattamento effettuato prima.`,
        'Puoi anche presentare reclamo all’Agenzia spagnola per la protezione dei dati (aepd.es).',
      ),
    },
  ],
};

/** Posición de «Encargado del tratamiento» en todos los idiomas: en la demo el responsable ya es FByte y sobra. */
const PROCESSOR_SECTION = 2;

export function privacySections(r: Holder, locale: Locale): LegalSection[] {
  const h = legalHolder(r);
  const sections = TEXTS[locale]({
    holder: h.name,
    taxLabel: h.taxLabel,
    taxId: h.taxId ?? '—',
    address: h.address ?? '—',
    email: h.email ?? '—',
    company: BRAND.company,
  });
  return h.isFbyte ? sections.filter((_, i) => i !== PROCESSOR_SECTION) : sections;
}
