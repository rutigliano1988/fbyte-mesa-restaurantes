import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbyteLegalNoticeSections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Aviso legal', robots: { index: false } };

export default function LegalNoticePage() {
  return <FbyteLegalPage title="Aviso legal" sections={fbyteLegalNoticeSections()} />;
}
