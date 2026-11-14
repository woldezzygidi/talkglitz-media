import type { Metadata } from 'next';
import { StudioBoard } from '@/components/StudioBoard';
import { SLOTS_LAGOS } from '@/lib/studio/slots';
import { listDrafts } from '@/lib/studio/store';
import type { Draft } from '@/lib/studio/types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Studio',
  robots: { index: false, follow: false },
};

export default async function StudioPage() {
  let drafts: Draft[];
  let error = '';
  try {
    drafts = await listDrafts();
  } catch (e) {
    drafts = [];
    error = (e as Error).message;
  }
  return <StudioBoard initial={drafts} slots={SLOTS_LAGOS} error={error} />;
}
