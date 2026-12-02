import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GENERIC_ERROR, type FormState } from '@/lib/forms';
import * as mini from '@/test/mini-react';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const mocked = { ...actual, useState: mini.useState, useRef: mini.useRef, useId: mini.useId };
  return { ...mocked, default: mocked };
});

const { ConfirmAction } = await import('./ConfirmAction');

let frames: Array<() => void> = [];
const runFrames = () => {
  const todo = frames;
  frames = [];
  todo.forEach((f) => f());
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
});
afterEach(() => {
  mini.unmountAll();
  vi.unstubAllGlobals();
});

function setup(action: () => Promise<FormState>) {
  const onResult = vi.fn();
  const onOpen = vi.fn();
  mini.mount(
    <ConfirmAction
      label="Quitar"
      question="¿Seguro?"
      confirmLabel="Sí, quitarlo"
      cancelLabel="No, dejarlo"
      pendingLabel="Quitando…"
      action={action}
      onResult={onResult}
      onOpen={onOpen}
    />,
  );
  return { onResult, onOpen };
}

async function open() {
  await mini.click(mini.button('Quitar'));
  runFrames();
}

describe('ConfirmAction', () => {
  it('al abrir, el foco va a «No, dejarlo» (la opción que no cambia nada)', async () => {
    const { onOpen } = setup(vi.fn());
    expect(mini.button('Sí, quitarlo')).toBeNull();
    await open();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(mini.focused()).toBe(mini.button('No, dejarlo'));
  });

  it('cancelar cierra, no llama a la acción y devuelve el foco al botón que abrió', async () => {
    const action = vi.fn();
    const { onResult } = setup(action);
    const opener = mini.button('Quitar');
    await open();
    await mini.click(mini.button('No, dejarlo'));
    runFrames();
    expect(action).not.toHaveBeenCalled();
    expect(onResult).not.toHaveBeenCalled();
    expect(mini.button('Sí, quitarlo')).toBeNull();
    expect(mini.focused()).toBe(opener);
    expect(mini.focused()).toBe(mini.button('Quitar'));
  });

  it('un doble clic en confirmar llama a la acción una sola vez; mientras tanto, aria-disabled y nunca disabled', async () => {
    let finish!: (r: FormState) => void;
    const action = vi.fn(() => new Promise<FormState>((r) => (finish = r)));
    const { onResult } = setup(action);
    await open();
    const confirm = mini.button('Sí, quitarlo')!;
    const onClick = confirm.props.onClick as () => void;
    onClick();
    onClick();
    await mini.flushPromises();
    expect(action).toHaveBeenCalledOnce();
    const pending = mini.button('Quitando…')!;
    expect(pending.props['aria-disabled']).toBe(true);
    expect(pending.props['aria-busy']).toBe(true);
    expect(pending.props.disabled).toBeUndefined();
    const cancel = mini.button('No, dejarlo')!;
    expect(cancel.props['aria-disabled']).toBe(true);
    expect(cancel.props.disabled).toBeUndefined();
    // Cancelar mientras se hace no hace nada.
    await mini.click(cancel);
    expect(mini.button('Quitando…')).not.toBeNull();
    finish({ success: 'Hecho.' });
    await mini.flushPromises();
    expect(onResult).toHaveBeenCalledOnce();
    expect(onResult).toHaveBeenCalledWith({ success: 'Hecho.' });
  });

  it('si la acción lanza: GENERIC_ERROR a onResult, la confirmación sigue abierta y no se propaga la excepción', async () => {
    const { onResult } = setup(vi.fn().mockRejectedValue(new Error('boom con datos personales')));
    await open();
    await expect(mini.click(mini.button('Sí, quitarlo'))).resolves.toBeUndefined();
    expect(onResult).toHaveBeenCalledWith({ error: GENERIC_ERROR });
    expect(mini.button('Sí, quitarlo')).not.toBeNull();
    expect(mini.button('Sí, quitarlo')!.props['aria-disabled']).toBeUndefined();
  });

  it('un resultado sin error ni mensaje cierra y el foco vuelve al botón de abrir (no al body)', async () => {
    const { onResult } = setup(vi.fn().mockResolvedValue({}));
    await open();
    await mini.click(mini.button('Sí, quitarlo'));
    runFrames();
    expect(onResult).toHaveBeenCalledWith({});
    expect(mini.button('Sí, quitarlo')).toBeNull();
    expect(mini.focused()).toBe(mini.button('Quitar'));
  });
});
