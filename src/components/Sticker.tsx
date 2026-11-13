import type { MediaKind } from '@/lib/types';
import { Icon } from './Icon';

/**
 * The yellow sticker says what you'll get when you open a post. Plain photos
 * are the default and carry none.
 */
export function Sticker({ kind, slideCount, className }: { kind: MediaKind; slideCount?: number; className?: string }) {
  if (kind === 'photo') return null;
  const label = kind === 'gallery' ? `${slideCount ?? ''} photos`.trim() : kind === 'reel' ? 'Reel' : 'Video';
  return (
    <span className={`sticker ${className ?? ''}`}>
      <Icon name={kind === 'gallery' ? 'gallery' : 'play'} size={14} />
      {label}
    </span>
  );
}
