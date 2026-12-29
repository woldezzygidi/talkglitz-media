import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AllStories, allStoriesPages, allStoriesPath } from '@/components/AllStories';
import { pageMeta } from '@/lib/meta';

type Params = { params: Promise<{ page: string }> };
export const dynamicParams = false;

// Page 1 lives at /topic/all-stories.
export function generateStaticParams() {
  return Array.from({ length: Math.max(1, allStoriesPages() - 1) }, (_, i) => ({ page: String(i + 2) }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const n = Number((await params).page);
  return pageMeta({
    title: `All stories, page ${n}`,
    description: `Every talkGlitz story, newest first. Page ${n}.`,
    path: allStoriesPath(n),
  });
}

export default async function Page({ params }: Params) {
  const n = Number((await params).page);
  if (!Number.isInteger(n) || n < 2 || n > allStoriesPages()) notFound();
  return <AllStories page={n} />;
}
