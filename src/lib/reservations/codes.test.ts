import { describe, expect, it } from 'vitest';
import { SOURCE_LABELS_ES } from './codes';

describe('etiquetas de origen', () => {
  it('online es «Online» (como en la vista del día)', () => {
    expect(SOURCE_LABELS_ES).toEqual({ online: 'Online', phone: 'Teléfono', walk_in: 'Walk-in' });
  });
});
