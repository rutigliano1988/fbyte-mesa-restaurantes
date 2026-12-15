import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';
import { ContactButtons } from '@/components/landing/ContactButtons';
import { buttonClass } from '@/components/ui/Button';
import { BRAND } from '@/config/brand';
import { contactLinks } from '@/lib/landing/contact';
import { LANDING } from '@/lib/landing/content';
import { LANDING_OG, LANDING_SHOTS } from '@/lib/landing/shots';

export async function generateMetadata(): Promise<Metadata> {
  // NEXT_PUBLIC_SITE_URL entra en el build; sin ella (pruebas, build local), las URLs quedan relativas.
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    title: { absolute: LANDING.title },
    description: LANDING.description,
    metadataBase: site ? new URL(site) : undefined,
    alternates: { canonical: '/' },
    openGraph: {
      type: 'website',
      locale: 'es_ES',
      url: '/',
      siteName: BRAND.productName,
      title: LANDING.title,
      description: LANDING.description,
      images: LANDING_OG ? [{ url: LANDING_OG.src, width: LANDING_OG.width, height: LANDING_OG.height, alt: LANDING.hero.title }] : undefined,
    },
    twitter: { card: LANDING_OG ? 'summary_large_image' : 'summary' },
  };
}

const section = 'mx-auto w-full max-w-5xl px-4';

export default function Home() {
  const links = contactLinks(BRAND.contact);
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className={`${section} flex items-center justify-between gap-4 py-6`}>
        <Logo />
        <Link href="/login" className={buttonClass('secondary')}>
          {LANDING.hero.login}
        </Link>
      </header>

      <main className="flex flex-col gap-20 pb-20">
        <section className={`${section} flex flex-col gap-6 pt-10`}>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-6xl" style={{ fontStretch: '108%' }}>
            {LANDING.hero.title}
          </h1>
          <p className="max-w-2xl text-lg text-muted">{LANDING.hero.text}</p>
          <p className="flex flex-wrap gap-3">
            <Link href="/demo" className={buttonClass('primary')}>
              {LANDING.hero.demo}
            </Link>
            {links.length > 0 && (
              <a href="#contacto" className={buttonClass('secondary')}>
                {LANDING.hero.contact}
              </a>
            )}
          </p>
        </section>

        <section className={section} aria-labelledby="funciones">
          <h2 id="funciones" className="text-3xl font-extrabold tracking-tight">
            {LANDING.features.title}
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LANDING.features.items.map((f) => (
              <li key={f.title} className="rounded-[6px_18px_18px_18px] border-[3px] border-ink bg-white p-6">
                <h3 className="text-lg font-extrabold">{f.title}</h3>
                <p className="mt-2 text-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {LANDING_SHOTS.length > 0 && (
          <section className={section} aria-labelledby="capturas">
            <h2 id="capturas" className="text-3xl font-extrabold tracking-tight">
              {LANDING.shots.title}
            </h2>
            <div className="mt-8 flex flex-wrap items-end gap-6">
              {LANDING_SHOTS.map((s) => (
                <figure key={s.src} className={s.device === 'mobile' ? 'w-[220px]' : 'w-full md:w-[calc(50%-12px)]'}>
                  <Image src={s.src} alt={s.alt} width={s.width} height={s.height} className="h-auto w-full rounded-[6px] border-[3px] border-ink" />
                </figure>
              ))}
            </div>
          </section>
        )}

        <section className={section} aria-labelledby="pasos">
          <h2 id="pasos" className="text-3xl font-extrabold tracking-tight">
            {LANDING.steps.title}
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {LANDING.steps.items.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-2">
                <span aria-hidden="true" className="text-4xl font-black text-navy">
                  {i + 1}
                </span>
                <h3 className="text-lg font-extrabold">{s.title}</h3>
                <p className="text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {links.length > 0 && (
          <section id="contacto" className={section} aria-labelledby="contacto-titulo">
            <div className="rounded-[6px_18px_18px_18px] border-[3px] border-ink bg-peach p-8">
              <h2 id="contacto-titulo" className="text-3xl font-extrabold tracking-tight">
                {LANDING.contact.title}
              </h2>
              <p className="mt-2 mb-6 text-lg">{LANDING.contact.text}</p>
              <ContactButtons links={links} />
            </div>
          </section>
        )}
      </main>

      <footer className={`${section} flex flex-wrap items-center justify-between gap-4 border-t-2 border-ink/15 py-8 text-sm text-muted`}>
        <a href={BRAND.companyUrl} className="hover:underline">
          {BRAND.company}
        </a>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/legal/aviso-legal" className="hover:underline">
            {LANDING.footer.legal}
          </Link>
          <Link href="/legal/privacidad" className="hover:underline">
            {LANDING.footer.privacy}
          </Link>
          <Link href="/legal/cookies" className="hover:underline">
            {LANDING.footer.cookies}
          </Link>
        </p>
      </footer>
    </div>
  );
}
