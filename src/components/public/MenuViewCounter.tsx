'use client';

import { useEffect } from 'react';
import { sendMenuView } from '@/lib/public/menu-view-counter';

/**
 * Cuenta una visita a la carta que se ve: al cargar la página en el navegador y cada vez que se cambia de carta (otra
 * pestaña). Cambiar de idioma con la misma carta no cuenta otra vez. No pinta nada, no usa cookies ni guarda nada en el
 * dispositivo.
 */
export function MenuViewCounter({ slug, menuId }: { slug: string; menuId: string }) {
  useEffect(() => {
    void sendMenuView(slug, menuId);
  }, [slug, menuId]);
  return null;
}
