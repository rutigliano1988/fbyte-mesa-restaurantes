import type { Metadata } from 'next';
import { FbyteLegalPage } from '@/components/legal/FbyteLegalPage';
import { fbytePrivacySections } from '@/lib/legal/fbyte';

export const metadata: Metadata = { title: 'Política de privacidad', robots: { index: false } };

export default function PrivacyPage() {
  return <FbyteLegalPage title="Política de privacidad" sections={fbytePrivacySections()} />;
}
