import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GENERIC_ERROR, type FormState } from '@/lib/forms';
import * as mini from '@/test/mini-react';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const mocked = { ...actual, useState: mini.useState, useRef: mini.useRef, useId: mini.useId };
  return { ...mocked, default: mocked };
});
const revokeMarketing = vi.fn<(restaurantId: string, customerId: string) => Promise<FormState>>();
vi.mock('@/lib/actions/customers', () => ({ revokeMarketing: (...a: [string, string]) => revokeMarketing(...a) }));

const { MarketingConsent } = await import('./MarketingConsent');

let frames: Array<() => void> = [];
const runFrames = () => {
  const todo = frames;
  frames = [];
  todo.forEach((f) => f());
};

beforeEach(() => {
  frames = [];
  revokeMarketing.mockReset();
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
  mini.mount(<MarketingConsent restaurantId="r1" customerId="c1" optedIn since="15/01/2025 12:00" canRevoke />);
});
afterEach(() => {
  mini.unmountAll();
  vi.unstubAllGlobals();
});

async function confirm() {
  await mini.click(mini.button('Quitar consentimiento'));
  runFrames();
  await mini.click(mini.button('Sí, quitarlo'));
  runFrames();
}

describe('MarketingConsent', () => {
  it('llama a revokeMarketing con el restaurante y el cliente; el mensaje llega a la región aria-live y el foco, al estado', async () => {
    revokeMarketing.mockResolvedValue({ success: 'Consentimiento quitado.' });
    await confirm();
    expect(revokeMarketing).toHaveBeenCalledExactlyOnceWith('r1', 'c1');
    expect(mini.liveRegion().text).toBe('Consentimiento quitado.');
    expect(mini.alertRegion().text).toBe('');
    expect(mini.focused()).toBe(mini.status());
  });

  it('un error genérico va a la región role="alert", la confirmación sigue abierta y el foco no se mueve al estado', async () => {
    revokeMarketing.mockRejectedValue(new Error('boom'));
    await confirm();
    expect(mini.alertRegion().text).toBe(GENERIC_ERROR);
    expect(mini.liveRegion().text).toBe('');
    expect(mini.button('Sí, quitarlo')).not.toBeNull();
    expect(mini.focused()).not.toBe(mini.status());
  });

  it('un resultado sin error ni mensaje: el foco va al estado, no al body', async () => {
    revokeMarketing.mockResolvedValue({});
    await confirm();
    expect(mini.button('Sí, quitarlo')).toBeNull();
    expect(mini.focused()).toBe(mini.status());
  });

  it('al reabrir la confirmación se limpia el aviso anterior', async () => {
    revokeMarketing.mockRejectedValue(new Error('boom'));
    await confirm();
    await mini.click(mini.button('No, dejarlo'));
    runFrames();
    await mini.click(mini.button('Quitar consentimiento'));
    expect(mini.alertRegion().text).toBe('');
  });
});
