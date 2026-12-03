import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FbyteLegalLinks } from '@/components/legal/FbyteLegalLinks';
import CookiesPage from './cookies/page';
import LegalNoticePage from './aviso-legal/page';
import PrivacyPage from './privacidad/page';

describe('páginas legales de FByte', () => {
  it('cada una con su título, el aviso de plantilla, los datos pendientes y el pie con las tres', () => {
    for (const [Page, title, fragment] of [
      [LegalNoticePage, 'Aviso legal', 'con NIF PENDIENTE'],
      [PrivacyPage, 'Política de privacidad', 'Tu nombre y tu email'],
      [CookiesPage, 'Política de cookies', '«sb-»'],
    ] as const) {
      const html = renderToStaticMarkup(<Page />);
      expect(html, title).toContain(`>${title}</h1>`);
      expect(html, title).toContain('PENDIENTE DE REVISIÓN LEGAL');
      expect(html, title).toContain(fragment);
      for (const href of ['/legal/aviso-legal', '/legal/privacidad', '/legal/cookies']) expect(html, title).toContain(`href="${href}"`);
    }
  });

  it('el pie es una navegación con nombre', () => {
    const html = renderToStaticMarkup(<FbyteLegalLinks />);
    expect(html).toContain('<nav aria-label="Textos legales"');
    expect(html).toContain('>Aviso legal</a>');
    expect(html).toContain('>Privacidad</a>');
    expect(html).toContain('>Cookies</a>');
  });
});
