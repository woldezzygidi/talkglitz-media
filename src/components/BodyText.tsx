import Link from '@/components/Link';
import { bodyPieces } from '@/lib/bodyLinks';

/** One story paragraph, with its links made clickable (see lib/bodyLinks). */
export function BodyText({ text, titles }: { text: string; titles: Record<string, string> }) {
  const pieces = bodyPieces(text, (slug) => titles[slug]);
  return (
    <p>
      {pieces.map((p, i) =>
        'href' in p ? (
          p.external ? (
            <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">
              {p.text}
            </a>
          ) : (
            <Link key={i} href={p.href} className="body-link">
              {p.text}
            </Link>
          )
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}
