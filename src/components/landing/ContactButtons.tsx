import { buttonClass } from '@/components/ui/Button';
import type { ContactLink } from '@/lib/landing/contact';

/** WhatsApp (naranja, texto ink) y email (secundario). */
export function ContactButtons({ links }: { links: ContactLink[] }) {
  return (
    <p className="flex flex-wrap gap-3">
      {links.map((l) =>
        l.kind === 'whatsapp' ? (
          <a key={l.kind} href={l.href} target="_blank" rel="noopener noreferrer" className={buttonClass('primary')}>
            {l.label}
          </a>
        ) : (
          <a key={l.kind} href={l.href} className={buttonClass('secondary')}>
            {l.label}
          </a>
        ),
      )}
    </p>
  );
}
