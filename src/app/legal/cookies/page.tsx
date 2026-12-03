import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbyteCookieSections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Política de cookies', robots: { index: false } };

export default function CookiesPage() {
  return <FbyteLegalPage title="Política de cookies" sections={fbyteCookieSections()} />;
}
