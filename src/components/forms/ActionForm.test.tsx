import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { ActionForm } = await import('./ActionForm');

const action = vi.fn(async () => ({}));
const render = (props: { submitDisabled?: boolean } = {}) =>
  renderToStaticMarkup(
    <ActionForm action={action} submitLabel="Guardar" pendingLabel="Guardando…" {...props}>
      <input name="x" />
    </ActionForm>,
  );

describe('ActionForm (render estático)', () => {
  it('sin mensajes, las regiones de aviso siguen en el árbol de accesibilidad (sin display:none)', () => {
    const html = render();
    const alert = html.match(/<div role="alert"[^>]*>/)?.[0];
    const live = html.match(/<div aria-live="polite"[^>]*>/)?.[0];
    expect(alert).toBeDefined();
    expect(live).toBeDefined();
    for (const tag of [alert!, live!]) {
      expect(tag).not.toMatch(/(^|[\s"])(empty:)?hidden([\s"]|$)/);
    }
  });

  it('con submitDisabled el botón lleva aria-disabled y no disabled', () => {
    const button = render({ submitDisabled: true }).match(/<button[^>]*>/)![0];
    expect(button).toContain('aria-disabled="true"');
    expect(button).not.toMatch(/\sdisabled(=|\s|>)/);
  });

  it('sin submitDisabled no lleva ni aria-disabled ni disabled', () => {
    const button = render().match(/<button[^>]*>/)![0];
    expect(button).not.toContain('aria-disabled="');
    expect(button).not.toMatch(/\sdisabled(=|\s|>)/);
  });
});
