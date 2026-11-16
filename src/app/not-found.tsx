import Link from '@/components/Link';

export default function NotFound() {
  return (
    <section className="empty wrap">
      <h1 className="empty__title">That page isn’t here</h1>
      <p>The post may have been deleted from Instagram, or the link is mistyped.</p>
      <Link className="btn btn--solid" href="/">
        Go to the latest posts
      </Link>
    </section>
  );
}
