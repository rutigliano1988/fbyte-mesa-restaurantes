import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/admin/demo-actions', () => ({ resetDemoAction: vi.fn() }));
const { DemoCard } = await import('./DemoCard');

describe('tarjeta de la demo en /admin', () => {
  it('con demo: enlaces a /demo y a su panel, fecha del último reinicio y el botón (sin la confirmación todavía)', () => {
    const html = renderToStaticMarkup(<DemoCard demo={{ id: 'r-demo', createdAt: '2026-11-10T08:15:00Z' }} />);
    expect(html).toContain('Restaurante de demostración');
    expect(html).toMatch(/<a [^>]*href="\/demo"[^>]*>Ver la demo<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/panel\/r-demo"[^>]*>Abrir su panel<\/a>/);
    expect(html).toMatch(/Último reinicio: 10\/11\/2026, 0?9:15/);
    expect(html).toContain('>Reiniciar la demo</button>');
    expect(html).not.toContain('Sí, reiniciar la demo');
    expect(html).toContain('aria-live="polite"');
  });

  it('sin demo: lo dice y el botón la crea', () => {
    const html = renderToStaticMarkup(<DemoCard demo={null} />);
    expect(html).toContain('Todavía no hay demo. Créala con el botón.');
    expect(html).not.toContain('href="/demo"');
    expect(html).toContain('>Crear la demo</button>');
  });
});
