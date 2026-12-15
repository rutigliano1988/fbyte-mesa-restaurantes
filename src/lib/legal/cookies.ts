import { BRAND } from '@/config/brand';
import type { Locale } from '@/lib/i18n/locales';
import { getMessages } from '@/lib/i18n/messages';
import type { PublicRestaurant } from '@/lib/public/restaurant-schema';
import { legalHolder } from './holder';
import type { LegalSection } from './privacy';

type Holder = Pick<PublicRestaurant, 'name' | 'legalName' | 'taxId' | 'addressLine' | 'postalCode' | 'city' | 'contactEmail' | 'phone' | 'isDemo'>;
type Facts = { holder: string; email: string; company: string; product: string; viewMap: string };

/** Título de la política (pie de las páginas públicas, aviso del mapa y la propia página). */
export const COOKIE_POLICY_TITLE: Record<Locale, string> = {
  es: 'Política de cookies',
  en: 'Cookie policy',
  ca: 'Política de galetes',
  fr: 'Politique de cookies',
  de: 'Cookie-Richtlinie',
  it: 'Informativa sui cookie',
};

const lines = (...paragraphs: string[]) => paragraphs.join('\n');

/**
 * Política de cookies de la web del restaurante (plantilla PENDIENTE DE REVISIÓN LEGAL), en los seis idiomas: la web,
 * la carta y la reserva no usan cookies propias; el idioma va en la dirección; Google Maps solo si se pulsa «Ver mapa»;
 * Cloudflare Turnstile solo en la página de reservar.
 */
const TEXTS: Record<Locale, (f: Facts) => LegalSection[]> = {
  es: (f) => [
    { heading: 'Qué es una cookie', body: 'Una cookie es un pequeño archivo que una web guarda en tu navegador para recordar algo.' },
    {
      heading: 'Cookies de esta web',
      body: lines(
        `Esta web, la carta y la página de reservas de ${f.holder} no usan cookies propias: ni de análisis, ni de publicidad, ni para recordarte.`,
        'El idioma que eliges va en la dirección de la página (por ejemplo, ?lang=en), no en una cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `El mapa solo se carga si pulsas «${f.viewMap}». Entonces lo sirve Google, que puede usar sus propias cookies según su política de privacidad. Si no lo pulsas, Google no recibe nada.`,
    },
    {
      heading: 'Comprobación de que no eres un robot',
      body: 'En la página de reservas, Cloudflare Turnstile comprueba que no eres un robot antes de enviar la reserva. Solo se carga en esa página y no se usa para publicidad ni para seguirte por otras webs.',
    },
    {
      heading: 'Cómo controlarlas',
      body: 'Puedes borrar o bloquear las cookies desde la configuración de tu navegador. Si bloqueas Cloudflare, quizá no puedas reservar online: llama al restaurante.',
    },
    { heading: 'Contacto', body: `Si tienes dudas, escribe a ${f.email}. Esta web funciona con ${f.product}, de ${f.company}.` },
  ],
  en: (f) => [
    { heading: 'What a cookie is', body: 'A cookie is a small file that a website stores in your browser to remember something.' },
    {
      heading: 'Cookies on this website',
      body: lines(
        `This website, the menu and the booking page of ${f.holder} do not use their own cookies: no analytics, no advertising and nothing to remember you.`,
        'The language you choose goes in the page address (for example, ?lang=en), not in a cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `The map only loads if you press “${f.viewMap}”. It is then served by Google, which may use its own cookies under its privacy policy. If you do not press it, Google receives nothing.`,
    },
    {
      heading: 'Checking that you are not a robot',
      body: 'On the booking page, Cloudflare Turnstile checks that you are not a robot before your booking is sent. It only loads on that page and is not used for advertising or to follow you across other websites.',
    },
    {
      heading: 'How to control them',
      body: 'You can delete or block cookies in your browser settings. If you block Cloudflare, you may not be able to book online: please call the restaurant.',
    },
    { heading: 'Contact', body: `If you have any questions, write to ${f.email}. This website runs on ${f.product}, by ${f.company}.` },
  ],
  ca: (f) => [
    { heading: 'Què és una galeta', body: 'Una galeta (cookie) és un petit fitxer que un web desa al teu navegador per recordar alguna cosa.' },
    {
      heading: 'Galetes d’aquest web',
      body: lines(
        `Aquest web, la carta i la pàgina de reserves de ${f.holder} no fan servir galetes pròpies: ni d’anàlisi, ni de publicitat, ni per recordar-te.`,
        'L’idioma que tries va a l’adreça de la pàgina (per exemple, ?lang=en), no en una galeta.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `El mapa només es carrega si prems «${f.viewMap}». Aleshores el serveix Google, que pot fer servir les seves pròpies galetes segons la seva política de privadesa. Si no el prems, Google no rep res.`,
    },
    {
      heading: 'Comprovació que no ets un robot',
      body: 'A la pàgina de reserves, Cloudflare Turnstile comprova que no ets un robot abans d’enviar la reserva. Només es carrega en aquesta pàgina i no es fa servir per a publicitat ni per seguir-te per altres webs.',
    },
    {
      heading: 'Com controlar-les',
      body: 'Pots esborrar o bloquejar les galetes des de la configuració del teu navegador. Si bloqueges Cloudflare, potser no podràs reservar en línia: truca al restaurant.',
    },
    { heading: 'Contacte', body: `Si tens dubtes, escriu a ${f.email}. Aquest web funciona amb ${f.product}, de ${f.company}.` },
  ],
  fr: (f) => [
    { heading: 'Qu’est-ce qu’un cookie', body: 'Un cookie est un petit fichier qu’un site enregistre dans votre navigateur pour se souvenir de quelque chose.' },
    {
      heading: 'Les cookies de ce site',
      body: lines(
        `Ce site, la carte et la page de réservation de ${f.holder} n’utilisent pas de cookies propres : ni de mesure d’audience, ni de publicité, ni pour vous reconnaître.`,
        'La langue que vous choisissez figure dans l’adresse de la page (par exemple, ?lang=en), pas dans un cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `Le plan ne se charge que si vous appuyez sur « ${f.viewMap} ». Il est alors fourni par Google, qui peut utiliser ses propres cookies selon sa politique de confidentialité. Si vous n’appuyez pas, Google ne reçoit rien.`,
    },
    {
      heading: 'Vérification que vous n’êtes pas un robot',
      body: 'Sur la page de réservation, Cloudflare Turnstile vérifie que vous n’êtes pas un robot avant l’envoi de la réservation. Il ne se charge que sur cette page et ne sert ni à la publicité ni à vous suivre sur d’autres sites.',
    },
    {
      heading: 'Comment les contrôler',
      body: 'Vous pouvez supprimer ou bloquer les cookies dans les réglages de votre navigateur. Si vous bloquez Cloudflare, vous ne pourrez peut-être pas réserver en ligne : appelez le restaurant.',
    },
    { heading: 'Contact', body: `Pour toute question, écrivez à ${f.email}. Ce site fonctionne avec ${f.product}, de ${f.company}.` },
  ],
  de: (f) => [
    { heading: 'Was ein Cookie ist', body: 'Ein Cookie ist eine kleine Datei, die eine Website in Ihrem Browser speichert, um sich etwas zu merken.' },
    {
      heading: 'Cookies auf dieser Website',
      body: lines(
        `Diese Website, die Speisekarte und die Reservierungsseite von ${f.holder} verwenden keine eigenen Cookies: weder zur Analyse noch für Werbung noch, um Sie wiederzuerkennen.`,
        'Die gewählte Sprache steht in der Adresse der Seite (zum Beispiel ?lang=en), nicht in einem Cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `Die Karte wird nur geladen, wenn Sie auf „${f.viewMap}“ tippen. Dann stellt sie Google bereit, das nach seiner Datenschutzerklärung eigene Cookies verwenden kann. Wenn Sie nicht tippen, erhält Google nichts.`,
    },
    {
      heading: 'Prüfung, dass Sie kein Roboter sind',
      body: 'Auf der Reservierungsseite prüft Cloudflare Turnstile vor dem Absenden, dass Sie kein Roboter sind. Es wird nur auf dieser Seite geladen und weder für Werbung noch zur Verfolgung über andere Websites genutzt.',
    },
    {
      heading: 'So steuern Sie Cookies',
      body: 'Sie können Cookies in den Einstellungen Ihres Browsers löschen oder blockieren. Wenn Sie Cloudflare blockieren, können Sie vielleicht nicht online reservieren: Rufen Sie dann das Restaurant an.',
    },
    { heading: 'Kontakt', body: `Bei Fragen schreiben Sie an ${f.email}. Diese Website läuft mit ${f.product} von ${f.company}.` },
  ],
  it: (f) => [
    { heading: 'Che cos’è un cookie', body: 'Un cookie è un piccolo file che un sito salva nel tuo browser per ricordare qualcosa.' },
    {
      heading: 'Cookie di questo sito',
      body: lines(
        `Questo sito, il menù e la pagina di prenotazione di ${f.holder} non usano cookie propri: né di analisi, né pubblicitari, né per riconoscerti.`,
        'La lingua che scegli va nell’indirizzo della pagina (per esempio, ?lang=en), non in un cookie.',
      ),
    },
    {
      heading: 'Google Maps',
      body: `La mappa si carica solo se premi «${f.viewMap}». A quel punto la fornisce Google, che può usare i propri cookie secondo la sua informativa sulla privacy. Se non la premi, Google non riceve nulla.`,
    },
    {
      heading: 'Verifica che non sei un robot',
      body: 'Nella pagina di prenotazione, Cloudflare Turnstile verifica che non sei un robot prima di inviare la prenotazione. Si carica solo in quella pagina e non viene usato per la pubblicità né per seguirti su altri siti.',
    },
    {
      heading: 'Come controllarli',
      body: 'Puoi cancellare o bloccare i cookie dalle impostazioni del browser. Se blocchi Cloudflare, potresti non riuscire a prenotare online: chiama il ristorante.',
    },
    { heading: 'Contatti', body: `Per qualsiasi dubbio, scrivi a ${f.email}. Questo sito funziona con ${f.product}, di ${f.company}.` },
  ],
};

export function cookieSections(r: Holder, locale: Locale): LegalSection[] {
  const h = legalHolder(r);
  return TEXTS[locale]({
    holder: h.name,
    email: h.email ?? '—',
    company: BRAND.company,
    product: BRAND.productName,
    viewMap: getMessages(locale).viewMap,
  });
}
