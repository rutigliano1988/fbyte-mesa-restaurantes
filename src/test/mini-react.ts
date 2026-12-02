/**
 * Renderizador mínimo y ACOTADO para probar componentes cliente interactivos sin añadir dependencias (el repo no trae
 * jsdom ni Testing Library). Se enchufa con vi.mock('react', …) usando `reactHooks` y deja nodos «anfitriones» falsos
 * con los props tal cual: basta para comprobar foco, aria-* y clics.
 *
 * Soporta solo:
 * - `useState` (sin actualizaciones funcionales ni inicializador perezoso), `useRef` y `useId`;
 * - nodos con `focus()`;
 * - `requestAnimationFrame` en cola (lo simula cada prueba y lo vacía a mano).
 *
 * NO sirve para componentes con efectos, contexto ni transiciones: cualquier otro gancho (`useEffect`,
 * `useLayoutEffect`, `useContext`, `useTransition`, `useMemo`, `useCallback`, `useReducer`…) lanza un error claro. Para
 * esos casos, la convención del repo es sacar la lógica pura a un módulo aparte y probar el marcado con
 * `renderToStaticMarkup`. No se amplía: si hace falta más fidelidad, jsdom o Testing Library (decisión del controlador).
 */
import type { ReactElement, ReactNode } from 'react';

export type HostNode = { tag: string; props: Record<string, unknown>; text: string; children: HostNode[]; focus: () => void };
type Instance = { hooks: unknown[] };
type Ref = { current: unknown };

let root: ReactElement | null = null;
let tree: HostNode[] = [];
let activeElement: HostNode | null = null;
let current: { instance: Instance; index: number; path: string } | null = null;
const instances = new Map<string, Instance>();
const nodes = new Map<string, HostNode>();
let attached = new Set<Ref>();

export function useState<T>(initial: T): [T, (v: T) => void] {
  const c = current!;
  const i = c.index++;
  const hooks = c.instance.hooks;
  if (!(i in hooks)) hooks[i] = initial;
  return [
    hooks[i] as T,
    (v: T) => {
      hooks[i] = v;
      if (root) rerender();
    },
  ];
}
export function useRef<T>(initial: T): { current: T } {
  const c = current!;
  const i = c.index++;
  if (!(i in c.instance.hooks)) c.instance.hooks[i] = { current: initial };
  return c.instance.hooks[i] as { current: T };
}
export const useId = () => `:r${current!.path.replace(/\W/g, '')}:`;

function unsupported(name: string) {
  return () => {
    throw new Error(
      `mini-react no soporta ${name}: solo hay useState, useRef y useId. Saca la lógica a un módulo puro y prueba el marcado con renderToStaticMarkup.`,
    );
  };
}
const UNSUPPORTED_HOOKS = ['useEffect', 'useLayoutEffect', 'useInsertionEffect', 'useContext', 'useTransition', 'useMemo', 'useCallback', 'useReducer', 'useDeferredValue', 'useImperativeHandle', 'useSyncExternalStore', 'useOptimistic', 'useActionState'] as const;

/** Ganchos para `vi.mock('react', …)`: los soportados y, para el resto, versiones que lanzan un error claro. */
export const reactHooks: Record<string, unknown> = {
  ...Object.fromEntries(UNSUPPORTED_HOOKS.map((n) => [n, unsupported(n)])),
  useState,
  useRef,
  useId,
};

function textOf(children: HostNode[], own: string) {
  return own + children.map((c) => c.text).join('');
}

function expand(node: ReactNode, path: string, out: HostNode[]) {
  if (node === null || node === undefined || typeof node === 'boolean') return;
  if (Array.isArray(node)) return node.forEach((n, i) => expand(n, `${path}.${i}`, out));
  if (typeof node === 'string' || typeof node === 'number') {
    out.push({ tag: '#text', props: {}, text: String(node), children: [], focus: () => {} });
    return;
  }
  const el = node as ReactElement<Record<string, unknown>>;
  if (typeof el.type === 'function') {
    const key = `${path}/${el.type.name}`;
    const instance = instances.get(key) ?? { hooks: [] };
    instances.set(key, instance);
    const saved = current;
    current = { instance, index: 0, path: key };
    const result = (el.type as (p: unknown) => ReactNode)(el.props);
    current = saved;
    return expand(result, key, out);
  }
  if (typeof el.type === 'symbol') return expand(el.props.children as ReactNode, path, out); // Fragment
  const key = `${path}/${String(el.type)}`;
  let host = nodes.get(key);
  if (!host) {
    const created: HostNode = {
      tag: String(el.type),
      props: {},
      text: '',
      children: [],
      focus: () => {
        activeElement = created;
      },
    };
    host = created;
    nodes.set(key, host);
  }
  host.props = el.props;
  host.children = [];
  expand(el.props.children as ReactNode, key, host.children);
  host.text = textOf(host.children, '');
  const ref = (el as unknown as { ref?: Ref }).ref ?? (el.props.ref as Ref | undefined);
  if (ref) {
    ref.current = host;
    attached.add(ref);
  }
  out.push(host);
}

function rerender() {
  const before = attached;
  attached = new Set();
  const out: HostNode[] = [];
  expand(root, 'root', out);
  // Lo que ya no se pinta se desmonta: su ref queda a null y, si tenía el foco, el foco cae al body.
  for (const ref of before) if (!attached.has(ref)) ref.current = null;
  const live = new Set<HostNode>();
  const collect = (n: HostNode) => (live.add(n), n.children.forEach(collect));
  out.forEach(collect);
  if (activeElement && !live.has(activeElement)) activeElement = null;
  tree = out;
}

export function mount(element: ReactElement) {
  unmountAll();
  root = element;
  rerender();
}
export function unmountAll() {
  root = null;
  tree = [];
  activeElement = null;
  instances.clear();
  nodes.clear();
  attached = new Set();
}

export const focused = () => activeElement;

export function find(pred: (n: HostNode) => boolean): HostNode | null {
  let found: HostNode | null = null;
  const walk = (n: HostNode) => {
    if (!found && pred(n)) found = n;
    n.children.forEach(walk);
  };
  tree.forEach(walk);
  return found;
}
export const button = (name: string) => find((n) => n.tag === 'button' && n.text === name);
export const alertRegion = () => find((n) => n.props.role === 'alert')!;
export const liveRegion = () => find((n) => n.props['aria-live'] === 'polite')!;
export const status = () => find((n) => n.tag === 'p' && n.props.tabIndex === -1)!;

/** Pulsa un botón: ejecuta su onClick y deja que se resuelvan las promesas pendientes. */
export async function click(node: HostNode | null) {
  const onClick = node?.props.onClick as (() => unknown) | undefined;
  if (!onClick) throw new Error('No hay nada que pulsar');
  onClick();
  await flushPromises();
}
export const flushPromises = () => new Promise<void>((r) => setTimeout(r, 0));
