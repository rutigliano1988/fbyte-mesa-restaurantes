import { describe, expect, it } from 'vitest';
import { getBookingMessages } from '@/lib/i18n/booking';
import { LOCALES, type Locale } from '@/lib/i18n/locales';
import { SAMPLE_RESTAURANT } from '@/lib/public/fixtures';
import { privacySections } from './privacy';

type LocalFacts = {
  processors: string;
  years: string;
  hours: string;
  usa: string;
  frankfurt: string;
  allergies: string;
  noAutomated: string;
  article: (letter: string) => string;
  /** Hito 5A: el restaurante puede entregar los datos y borrarlos. */
  copyAndErase: string;
  /** Hito 5B: contar las visitas a la carta con la huella de la IP. */
  menuViews: string;
};

/** Lo que cambia con el idioma: subencargados, plazos, EE. UU., Fráncfort, alergias, decisiones automatizadas y la cita del art. 6.1. */
const LOCAL_FACTS: Record<Locale, LocalFacts> = {
  es: {
    processors: 'Supabase (UE), Vercel, Resend y Cloudflare (Turnstile)',
    years: '3 años',
    hours: 'un plazo máximo de 24 horas',
    usa: 'EE. UU.',
    frankfurt: 'Fráncfort',
    allergies: 'alergias',
    noAutomated: 'No tomamos decisiones automatizadas sobre ti.',
    article: (l) => `art. 6.1.${l} RGPD`,
    copyAndErase: 'El restaurante puede entregarte una copia de tus datos y borrarlos',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Contar las visitas a la carta sin cookies y evitar abusos: al abrir la carta calculamos una huella de tu IP',
  },
  en: {
    processors: 'Supabase (EU), Vercel, Resend and Cloudflare (Turnstile)',
    years: '3 years',
    hours: 'within 24 hours at the latest',
    usa: 'US',
    frankfurt: 'Frankfurt',
    allergies: 'allergies',
    noAutomated: 'We do not make automated decisions about you.',
    article: (l) => `Art. 6(1)(${l}) GDPR`,
    copyAndErase: 'The restaurant can give you a copy of your data and erase it',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Counting visits to the menu without cookies and preventing abuse: when you open the menu we calculate a fingerprint of your IP address',
  },
  ca: {
    processors: 'Supabase (UE), Vercel, Resend i Cloudflare (Turnstile)',
    years: '3 anys',
    hours: 'un termini màxim de 24 hores',
    usa: 'EUA',
    frankfurt: 'Frankfurt',
    allergies: 'al·lèrgies',
    noAutomated: 'No prenem decisions automatitzades sobre tu.',
    article: (l) => `art. 6.1.${l} RGPD`,
    copyAndErase: 'El restaurant et pot lliurar una còpia de les teves dades i esborrar-les',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Comptar les visites a la carta sense cookies i evitar abusos: en obrir la carta calculem una empremta de la teva IP',
  },
  fr: {
    processors: 'Supabase (UE), Vercel, Resend et Cloudflare (Turnstile)',
    years: '3 ans',
    hours: 'un délai maximal de 24 heures',
    usa: 'États-Unis',
    frankfurt: 'Francfort',
    allergies: 'allergies',
    noAutomated: 'Nous ne prenons aucune décision automatisée vous concernant.',
    article: (l) => `art. 6.1.${l} du RGPD`,
    copyAndErase: 'Le restaurant peut vous remettre une copie de vos données et les effacer',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Compter les visites de la carte sans cookies et éviter les abus : à l’ouverture de la carte, nous calculons une empreinte de votre adresse IP',
  },
  de: {
    processors: 'Supabase (EU), Vercel, Resend und Cloudflare (Turnstile)',
    years: '3 Jahren',
    hours: 'spätestens nach 24 Stunden',
    usa: 'USA',
    frankfurt: 'Frankfurt',
    allergies: 'Allergien',
    noAutomated: 'Wir treffen keine automatisierten Entscheidungen über Sie.',
    article: (l) => `Art. 6 Abs. 1 lit. ${l} DSGVO`,
    copyAndErase: 'Das Restaurant kann Ihnen eine Kopie Ihrer Daten aushändigen und sie löschen',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Besuche der Speisekarte ohne Cookies zählen und Missbrauch verhindern: Beim Öffnen der Speisekarte berechnen wir einen Fingerabdruck Ihrer IP-Adresse',
  },
  it: {
    processors: 'Supabase (UE), Vercel, Resend e Cloudflare (Turnstile)',
    years: '3 anni',
    hours: 'entro 24 ore al massimo',
    usa: 'USA',
    frankfurt: 'Francoforte',
    allergies: 'allergie',
    noAutomated: 'Non prendiamo decisioni automatizzate che ti riguardano.',
    article: (l) => `art. 6, par. 1, lett. ${l}) GDPR`,
    copyAndErase: 'Il ristorante può consegnarti una copia dei tuoi dati e cancellarli',
    /** Hito 5B: la huella de la IP también cuenta las visitas a la carta. */
    menuViews: 'Contare le visite al menu senza cookie e prevenire gli abusi: all’apertura del menu calcoliamo un’impronta del tuo indirizzo IP',
  },
};

/** Lo que la app no hace o no es cierto: ni enlace de baja en los envíos, ni la huella es un cifrado. */
const UNTRUE = /baja|unsubscribe|baixa|désinscri|abmelde|disiscri|cifrad|encrypt|xifrad|chiffr|verschlüssel|cifrat/i;

/** `needle` como palabras sueltas: «3 años» no vale dentro de «28013 años». */
const asWords = (needle: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u');

describe('política de privacidad de las reservas', () => {
  it('en los seis idiomas, con las mismas ocho secciones y lo que pide el art. 13 del RGPD', () => {
    for (const locale of LOCALES) {
      const sections = privacySections(SAMPLE_RESTAURANT, locale);
      expect(sections, locale).toHaveLength(8);
      const text = sections.map((s) => `${s.heading} ${s.body}`).join(' ');
      for (const fact of ['Taberna Pepe SL', 'B12345674', 'Calle Mayor 1, 28013 Madrid', 'hola@lataberna.es', 'FByte Solutions', 'aepd.es']) {
        expect(text, `${locale}: ${fact}`).toContain(fact);
      }
      const local = LOCAL_FACTS[locale];
      expect(text, `${locale}: subencargados`).toContain(local.processors);
      // Reserva (contrato o medidas precontractuales), ficha y seguridad (interés legítimo) y comerciales (consentimiento).
      for (const letter of ['a', 'b', 'f']) expect(text, `${locale}: art. 6.1.${letter}`).toContain(local.article(letter));
      for (const fact of [local.years, local.hours, local.usa, local.frankfurt, local.allergies]) expect(text, `${locale}: ${fact}`).toMatch(asWords(fact));
      expect(text, `${locale}: decisiones automatizadas`).toContain(local.noAutomated);
      expect(text, `${locale}: entregar y borrar`).toContain(local.copyAndErase);
      expect(text, `${locale}: visitas a la carta`).toContain(local.menuViews);
      expect(text, locale).not.toMatch(UNTRUE);
      // El campo de notas se llama igual que en el formulario.
      const notesLabel = getBookingMessages(locale).notes.replace(/\s*\(.*\)$/, '');
      expect(text, `${locale}: ${notesLabel}`).toMatch(asWords(notesLabel));
      for (const s of sections) expect(s.heading.trim() && s.body.trim(), locale).toBeTruthy();
      for (const s of sections) for (const line of s.body.split('\n')) expect(line.trim(), `${locale}: ${s.heading}`).not.toBe('');
    }
  });

  it('en castellano, los textos de la revisión (plazo, IP, transferencias, oposición y consentimiento)', () => {
    const text = privacySections(SAMPLE_RESTAURANT, 'es').map((s) => s.body).join(' ');
    expect(text).not.toContain('Mientras sea necesario');
    expect(text).not.toMatch(/más adelante/);
    for (const sentence of [
      'Cloudflare Turnstile comprueba tu navegador y tu IP, y en nuestra base de datos solo guardamos una huella de tu IP de la que no se puede sacar la IP y que se borra en un plazo máximo de 24 horas. Nuestro proveedor de alojamiento (Vercel) guarda la IP en sus registros técnicos durante unos días.',
      'Vercel, Resend y Cloudflare son empresas de EE. UU.: los datos que tratan pueden transferirse a ese país, con la garantía del Marco de Privacidad de Datos UE-EE. UU. o de cláusulas contractuales tipo.',
      'Puedes oponerte en cualquier momento a que tratemos tus datos para tu historial y para proteger el formulario escribiendo a hola@lataberna.es.',
      'Puedes retirar tu consentimiento a las comunicaciones comerciales cuando quieras escribiendo a hola@lataberna.es. Retirarlo no afecta a la licitud del tratamiento anterior.',
      'También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).',
      'Contar las visitas a la carta sin cookies y evitar abusos: al abrir la carta calculamos una huella de tu IP de la que no se puede sacar la IP y que se borra en un plazo máximo de 24 horas. Base legal: el interés legítimo en medir el uso de la carta y en la seguridad del servicio (art. 6.1.f RGPD).',
      'El restaurante puede entregarte una copia de tus datos y borrarlos: tus reservas se quedan, sin datos personales, para sus estadísticas.',
    ]) {
      expect(text).toContain(sentence);
    }
  });

  it('sin razón social usa el nombre del restaurante', () => {
    const responsible = privacySections({ ...SAMPLE_RESTAURANT, legalName: null }, 'es').find((s) => s.heading === 'Responsable');
    expect(responsible?.body).toContain('La Taberna de Pepe');
  });
});

describe('privacidad de la demo', () => {
  const DEMO = { ...SAMPLE_RESTAURANT, isDemo: true };
  const FBYTE_FACTS = ['FByte Solutions LLC', 'EIN 35-2988815', '1209 Mountain Road Pl NE, Ste N, Albuquerque, NM 87110, USA', 'info@fbytesolutions.com'];

  it('el responsable es FByte, con su EIN, y no hay un encargado aparte, en los seis idiomas', () => {
    for (const locale of LOCALES) {
      const normal = privacySections(SAMPLE_RESTAURANT, locale);
      const demo = privacySections(DEMO, locale);
      expect(demo.map((s) => s.heading), locale).toEqual(normal.filter((_, i) => i !== 2).map((s) => s.heading));
      const responsible = demo[1].body;
      for (const fact of FBYTE_FACTS) expect(responsible, `${locale}: ${fact}`).toContain(fact);
      const all = demo.map((s) => s.body).join('\n');
      for (const invented of ['Taberna Pepe SL', 'B12345674', 'hola@lataberna.es', 'Calle Mayor 1']) expect(all, `${locale}: ${invented}`).not.toContain(invented);
    }
  });

  it('la sección que quita es la del encargado del tratamiento', () => {
    expect(privacySections(SAMPLE_RESTAURANT, 'es')[2].heading).toBe('Encargado del tratamiento');
    expect(privacySections(SAMPLE_RESTAURANT, 'en')[2].heading).toBe('Processor');
  });

  it('un restaurante sigue diciendo CIF/NIF', () => {
    expect(privacySections(SAMPLE_RESTAURANT, 'es').find((s) => s.heading === 'Responsable')?.body).toContain('con CIF/NIF B12345674');
  });
});
