import type { Metadata } from 'next';
import { SoundLab } from '@/components/dev/SoundLab';

// Development only: `.dev.tsx` is a page extension only under `next dev` (next.config.ts), so a
// production build has no /[locale]/dev/sounds route (404) and none of this code.
export const metadata: Metadata = { title: 'Sound lab', robots: { index: false, follow: false } };

export default function SoundLabPage() {
  return <SoundLab />;
}
