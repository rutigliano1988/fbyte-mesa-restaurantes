import { afterEach, describe, expect, it, vi } from 'vitest';
import * as mini from '@/test/mini-react';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const mocked = { ...actual, ...mini.reactHooks };
  return { ...mocked, default: mocked };
});

const React = await import('react');

afterEach(() => mini.unmountAll());

describe('mini-react', () => {
  it.each(['useEffect', 'useLayoutEffect', 'useContext', 'useTransition', 'useMemo', 'useCallback', 'useReducer'])(
    'un componente que usa %s falla con un error claro',
    (hook) => {
      const Broken = () => {
        (React as unknown as Record<string, () => unknown>)[hook]();
        return null;
      };
      expect(() => mini.mount(<Broken />)).toThrow(`mini-react no soporta ${hook}:`);
    },
  );

  it('los ganchos soportados siguen funcionando', () => {
    const Ok = () => {
      const [n] = React.useState(1);
      return <p>{n}</p>;
    };
    mini.mount(<Ok />);
    expect(mini.find((x) => x.tag === 'p')?.text).toBe('1');
  });
});
