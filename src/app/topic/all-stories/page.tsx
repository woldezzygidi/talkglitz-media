import { AllStories, allStoriesPath } from '@/components/AllStories';
import { pageMeta } from '@/lib/meta';

export const metadata = pageMeta({
  title: 'All stories',
  description: 'Every talkGlitz story, newest first: Nigerian celebrity news, music, Nollywood and pop culture.',
  path: allStoriesPath(1),
});

export default function Page() {
  return <AllStories page={1} />;
}
