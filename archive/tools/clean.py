"""
Turns the WordPress export into clean, image-free article data for the archive.

Every image, gallery, caption, audio/video player and dead media link is
removed, so no archived page can ever show a broken picture. Embeds become
plain "Watch on YouTube"-style links. Internal links are pointed at the
archive. Output goes to ../talkglitz-archive/data/.
"""

import gzip
import html
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlparse as _urlparse, ParseResult


def urlparse(url):
    """urlparse that never raises: a malformed link is treated as an empty one."""
    try:
        return _urlparse(url)
    except ValueError:
        return ParseResult('', '', '', '', '', '')

from lxml import etree
from lxml import html as lhtml

NS = {
    'wp': 'http://wordpress.org/export/1.2/',
    'content': 'http://purl.org/rss/1.0/modules/content/',
    'dc': 'http://purl.org/dc/elements/1.1/',
}
SRC = Path('export.xml')
OUT = Path('/home/claude/talkglitz-archive/data')
SITE = 'talkglitz.media'

MEDIA_EXT = re.compile(r'\.(jpe?g|png|gif|webp|bmp|svg|heic|mp3|mp4|m4a|wav|aac|ogg|mov|avi|3gp|zip|rar|apk)(\?.*)?$', re.I)
DEAD_HOSTS = ('files.talkglitz.tv', 'bp.blogspot.com', 'googleusercontent.com', 'kiwi6.com', 'wp.com')
DOWNLOADISH = re.compile(r'download|listen|stream|play|mp3|audio|get (it|the)', re.I)

# Real shortcodes. Bracketed words like [Chorus] or [sic] are text and stay.
DROP_BLOCK = re.compile(
    r'\[(caption|gallery|audio|video|videopress|playlist|easy_media_download|wpvideo)\b[^\]]*\]'
    r'(.*?\[/\1\])?',
    re.I | re.S,
)
EMBED_SC = re.compile(r'\[embed[^\]]*\](.*?)\[/embed\]', re.I | re.S)
STRAY_SC = re.compile(r'\[/?(caption|gallery|audio|video|videopress|playlist|easy_media_download|embed|wpvideo)\b[^\]]*\]', re.I)

# Sentences pointing at pictures, players or files that are no longer on the page.
MEDIA_WORD = r'(photos?|pics?|pictures?|images?|snaps?|shots?|slides?|gallery|video|clip|audio|song|track|music|mp3|ep|album)'
POINTER_SENTENCE = re.compile(
    r'(?:(?<=^)|(?<=[.!?]\s)|(?<=[.!?]))\s*[^.!?\n]{0,90}?'
    r'(?:\b(?:see|check|view|watch|swipe|scroll|listen|download|stream|enjoy|get|hear|grab|cop)\b[^.!?\n]{0,60}?\b(?:below|above|here|now)\b'
    r'|\b' + MEDIA_WORD + r'\b[^.!?\n]{0,40}?\b(?:below|above)\b)'
    r'[^.!?\n]{0,30}[.!?:…]*',
    re.I,
)

# Leftover pointers at pictures that no longer exist.
PHOTO_TOKEN = re.compile(r'\s*[\[(]\s*(photos?|pics?|pictures?|images?)\s*[\])]\s*', re.I)
PHOTO_LINE = re.compile(
    r'^\W*((see|check( out)?|view|more|watch|swipe|scroll)\b.{0,40}\b(photos?|pics?|pictures?|images?|snaps?|shots?)\b'
    r'|(photos?|pics?|pictures?|images?)\s*(below|here|credit|source)?\s*:?)\W*$',
    re.I,
)

BLOCK_TAGS = 'p|div|h[1-6]|ul|ol|li|blockquote|table|thead|tbody|tr|td|th|figure|pre|hr|section|aside|script|style|iframe|form|address|dl|dd|dt|header|footer|article|nav'
STARTS_BLOCK = re.compile(rf'^\s*<\/?({BLOCK_TAGS})\b', re.I)

KEEP = {'p', 'br', 'a', 'strong', 'b', 'em', 'i', 'u', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li',
        'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'hr', 'pre', 'sup', 'sub', 'cite', 'q'}
REMOVE = {'img', 'picture', 'source', 'svg', 'video', 'audio', 'object', 'embed', 'script', 'style', 'noscript',
          'form', 'input', 'button', 'select', 'textarea', 'ins', 'canvas', 'map', 'iframe', 'figcaption', 'link', 'meta'}


def autop(text: str) -> str:
    """A small version of WordPress's wpautop: blank lines become paragraphs."""
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    pres = []

    def keep_pre(m):
        pres.append(m.group(0))
        return f'\x00PRE{len(pres) - 1}\x00'

    text = re.sub(r'<pre\b.*?</pre>', keep_pre, text, flags=re.S | re.I)
    # Block tags always start their own chunk.
    text = re.sub(rf'(<(?:{BLOCK_TAGS})\b[^>]*>)', r'\n\n\1', text, flags=re.I)
    text = re.sub(rf'(</(?:{BLOCK_TAGS})>)', r'\1\n\n', text, flags=re.I)
    out = []
    for chunk in re.split(r'\n\s*\n', text):
        chunk = chunk.strip()
        if not chunk:
            continue
        if STARTS_BLOCK.match(chunk) or chunk.startswith('\x00PRE'):
            out.append(chunk)
        else:
            out.append('<p>' + chunk.replace('\n', '<br>\n') + '</p>')
    text = '\n'.join(out)
    return re.sub(r'\x00PRE(\d+)\x00', lambda m: pres[int(m.group(1))], text)


def provider_label(url: str) -> str:
    host = urlparse(url).netloc.lower()
    if 'youtu' in host:
        return 'Watch on YouTube'
    if 'instagram' in host:
        return 'View on Instagram'
    if 'twitter' in host or host in ('x.com', 'www.x.com'):
        return 'View on X'
    if 'tiktok' in host:
        return 'Watch on TikTok'
    if 'facebook' in host or 'fb.watch' in host:
        return 'View on Facebook'
    if 'spotify' in host:
        return 'Listen on Spotify'
    if 'audiomack' in host:
        return 'Listen on Audiomack'
    if 'soundcloud' in host:
        return 'Listen on SoundCloud'
    if 'apple.com' in host:
        return 'Listen on Apple Music'
    return 'Open link'


def embed_link(url: str) -> str:
    url = html.unescape(url.strip())
    if not re.match(r'https?://', url) or is_dead(url):
        return ''
    return f'<p class="out"><a href="{html.escape(url, quote=True)}">{provider_label(url)}</a></p>'


def is_dead(url: str) -> bool:
    p = urlparse(url)
    if not p.netloc and url.startswith(('http://', 'https://')):
        return True  # unparseable
    host = p.netloc.lower()
    if any(h in host for h in DEAD_HOSTS):
        return True
    if MEDIA_EXT.search(p.path):
        return True
    if host.endswith(SITE) and ('/wp-content/' in p.path or '/wp-includes/' in p.path):
        return True
    return False


class Cleaner:
    def __init__(self, slugs: set[str], cats: set[str], tags: set[str], authors: set[str]):
        self.slugs, self.cats, self.tags, self.authors = slugs, cats, tags, authors
        self.stats = Counter()

    def internal(self, url: str) -> str | None:
        """Rewrite a talkglitz.media link to its archive path, or None if it leads nowhere."""
        p = urlparse(url)
        parts = [x for x in p.path.split('/') if x]
        if not parts:
            return 'HOME'
        if len(parts) == 1 and parts[0] in self.slugs:
            return f'/{parts[0]}/'
        if len(parts) >= 2 and parts[0] == 'category' and parts[-1] in self.cats:
            return f'/category/{parts[-1]}/'
        if len(parts) == 2 and parts[0] == 'tag' and parts[1] in self.tags:
            return f'/tag/{parts[1]}/'
        if len(parts) == 2 and parts[0] == 'author' and parts[1] in self.authors:
            return f'/author/{parts[1]}/'
        return None

    def clean(self, raw: str) -> str:
        s = raw
        s = EMBED_SC.sub(lambda m: embed_link(m.group(1)), s)
        s, n = DROP_BLOCK.subn('', s)
        self.stats['shortcode blocks removed'] += n
        s = STRAY_SC.sub('', s)
        # WordPress block comments carry no content.
        s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
        # Bare URLs on their own line are oEmbeds in WordPress.
        s = re.sub(r'(?m)^\s*(https?://\S+)\s*$', lambda m: embed_link(m.group(1)) or '', s)
        s = autop(s)

        try:
            root = lhtml.fragment_fromstring(s, create_parent='div')
        except Exception:
            self.stats['unparseable'] += 1
            return ''

        # Social embeds: keep a link to the original, drop the copied markup.
        for bq in root.xpath('//blockquote[contains(@class,"instagram-media") or contains(@class,"twitter-tweet") or contains(@class,"tiktok-embed")]'):
            url = bq.get('data-instgrm-permalink') or bq.get('cite') or ''
            if not url:
                links = [a.get('href', '') for a in bq.iter('a') if a.get('href', '').startswith('http')]
                url = links[-1] if links else ''
            url = url.split('?')[0]
            replace_with(bq, embed_link(url) if url else '')
            self.stats['social embeds linked'] += 1

        # Block-editor embeds and iframes.
        for fig in root.xpath('//figure[contains(@class,"wp-block-embed")]'):
            url = (fig.text_content() or '').strip().split()[0] if (fig.text_content() or '').strip() else ''
            replace_with(fig, embed_link(url) if url.startswith('http') else '')
        for fr in root.xpath('//iframe'):
            src = fr.get('src') or ''
            m = re.search(r'youtube(?:-nocookie)?\.com/embed/([\w-]{6,})', src)
            if m:
                replace_with(fr, embed_link(f'https://www.youtube.com/watch?v={m.group(1)}'))
            elif 'instagram.com/p/' in src or 'instagram.com/reel/' in src:
                replace_with(fr, embed_link(src.split('/embed')[0] + '/'))
            else:
                drop(fr)
            self.stats['iframes handled'] += 1

        # Everything that is or wraps a picture or player.
        for el in root.xpath('//figure | //*[contains(@class,"wp-block-image") or contains(@class,"wp-block-gallery") '
                             'or contains(@class,"gallery") or contains(@class,"wp-block-audio") or contains(@class,"wp-block-video") '
                             'or contains(@class,"wp-caption") or contains(@class,"ad-container") or contains(@class,"widget_vanguard_ad") '
                             'or contains(@class,"scaip") or contains(@class,"sharedaddy") or contains(@class,"jp-relatedposts")]'):
            if el.getparent() is not None:
                drop(el)
                self.stats['image/player wrappers removed'] += 1
        for el in list(root.iter()):
            if el is root or not isinstance(el.tag, str):
                continue
            if el.tag.lower() in REMOVE and el.getparent() is not None:
                drop(el)
            elif el.tag.lower() == 'aside' and el.getparent() is not None:
                drop(el)

        # Links.
        for a in list(root.iter('a')):
            href = (a.get('href') or '').strip()
            text = (a.text_content() or '').strip()
            if not href or href.startswith(('javascript:', '#', 'mailto:')) and not href.startswith('mailto:'):
                unwrap(a)
                continue
            if href.startswith('//'):
                href = 'https:' + href
            if is_dead(href):
                # A "Download" button for a file that is gone has nothing left to say.
                if DOWNLOADISH.search(text) or not text or re.match(r'https?://', text):
                    drop(a)
                    self.stats['dead download links removed'] += 1
                else:
                    unwrap(a)
                    self.stats['dead links unwrapped'] += 1
                continue
            host = urlparse(href).netloc.lower()
            if host.endswith(SITE) or host.endswith('talkglitz.tv'):
                target = self.internal(href) if host.endswith(SITE) else None
                if target == 'HOME':
                    target = '/'
                if target:
                    keep_only(a, {'href': target})
                    self.stats['internal links kept'] += 1
                else:
                    unwrap(a)
                    self.stats['internal links to missing pages unwrapped'] += 1
                continue
            if not href.startswith(('http://', 'https://', 'mailto:')):
                unwrap(a)
                continue
            keep_only(a, {'href': href, 'rel': 'noopener nofollow', 'target': '_blank'})

        # Tags and attributes.
        for el in list(root.iter()):
            if el is root or not isinstance(el.tag, str):
                if not isinstance(el.tag, str) and el.getparent() is not None:
                    drop(el)  # stray comments / processing instructions
                continue
            t = el.tag.lower()
            if t == 'h1':
                el.tag = 'h2'
                t = 'h2'
            if t in ('h4', 'h5', 'h6', 'h3', 'h2') and len(el.text_content()) > 140:
                el.tag = 'p'  # a whole paragraph styled as a heading
                t = 'p'
            if t == 'a':
                continue
            if t == 'p' and 'out' in (el.get('class') or ''):
                keep_only(el, {'class': 'out'})
                continue
            if t not in KEEP:
                unwrap(el)
                continue
            keep_only(el, {})

        # Text that still points at pictures.
        for el in list(root.iter('p', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'strong', 'em', 'b')):
            if el.getparent() is None:
                continue
            txt = (el.text_content() or '').strip()
            if txt and len(txt) < 90 and PHOTO_LINE.match(txt) and not el.xpath('.//a'):
                drop(el)
                self.stats['"see photos below" lines removed'] += 1
        for node in root.iter():
            for attr in ('text', 'tail'):
                v = getattr(node, attr)
                if not v:
                    continue
                w = PHOTO_TOKEN.sub(' ', v)
                w2 = POINTER_SENTENCE.sub('', w)
                if w2 != w:
                    self.stats['"see photos/listen below" sentences removed'] += 1
                if w2 != v:
                    setattr(node, attr, w2 if w2.strip() or not v.strip() else '')
        # A paragraph that was only a pointer may now be a bare "Enjoy!" or a colon.
        for el in list(root.iter('p', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'b')):
            if el.getparent() is None:
                continue
            txt = re.sub(r'[\s:.!…\-–—👇🏾👇🏽👇🏿👇]+', '', el.text_content() or '')
            if txt.lower() in ('', 'enjoy', 'enjoyit', 'download', 'listen', 'below', 'here') and not el.xpath('.//a'):
                drop(el)

        # Empty blocks and runs of line breaks.
        changed = True
        while changed:
            changed = False
            for el in list(root.iter('p', 'li', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'pre', 'td', 'tr', 'table')):
                if el.getparent() is None:
                    continue
                if not (el.text_content() or '').replace('\xa0', '').strip() and not el.xpath('.//hr'):
                    drop(el)
                    changed = True
        for p in root.iter('p', 'li', 'blockquote', 'td'):
            trim_breaks(p)

        out = ''.join(lhtml.tostring(c, encoding='unicode') for c in root)
        if root.text and root.text.strip():
            out = f'<p>{html.escape(root.text.strip())}</p>' + out
        out = re.sub(r'(<br>\s*){3,}', '<br><br>', out)
        out = re.sub(r'&nbsp;|\xa0', ' ', out)
        out = re.sub(r'[ \t]{2,}', ' ', out)
        out = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', out)
        return out.strip()


def drop(el):
    """Remove an element but keep the text that follows it."""
    parent = el.getparent()
    if parent is None:
        return
    tail = el.tail
    prev = el.getprevious()
    if tail:
        if prev is not None:
            prev.tail = (prev.tail or '') + tail
        else:
            parent.text = (parent.text or '') + tail
    parent.remove(el)


def unwrap(el):
    el.drop_tag()


def replace_with(el, markup: str):
    parent = el.getparent()
    if parent is None:
        return
    if markup:
        new = lhtml.fragment_fromstring(markup)
        new.tail = el.tail
        parent.replace(el, new)
    else:
        drop(el)


def keep_only(el, attrs: dict):
    for k in list(el.attrib):
        del el.attrib[k]
    for k, v in attrs.items():
        el.set(k, v)


def trim_breaks(el):
    kids = list(el)
    while kids and kids[0].tag == 'br' and not (el.text or '').strip():
        drop(kids[0])
        kids = list(el)
    while kids and kids[-1].tag == 'br' and not (kids[-1].tail or '').strip():
        drop(kids[-1])
        kids = list(el)


def text_of(fragment: str) -> str:
    if not fragment:
        return ''
    t = lhtml.fragment_fromstring(fragment, create_parent='div').text_content()
    return re.sub(r'\s+', ' ', t).strip()


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 0

    # Pass 1: names and the set of published slugs.
    cats, tags, authors, slugs = {}, {}, {}, set()
    for ev, el in etree.iterparse(str(SRC), events=('end',), recover=True, huge_tree=True):
        tag = etree.QName(el).localname if isinstance(el.tag, str) else ''
        if tag == 'category' and el.getparent() is not None and etree.QName(el.getparent()).localname == 'channel':
            pass
        if tag == 'author' and etree.QName(el).namespace == NS['wp']:
            login = el.findtext('wp:author_login', namespaces=NS)
            authors[login] = html.unescape(el.findtext('wp:author_display_name', namespaces=NS) or login)
            el.clear()
        elif tag == 'category' and etree.QName(el).namespace == NS['wp']:
            slug = el.findtext('wp:category_nicename', namespaces=NS)
            cats[slug] = {
                'name': html.unescape(el.findtext('wp:cat_name', namespaces=NS) or slug),
                'parent': el.findtext('wp:category_parent', namespaces=NS) or '',
            }
            el.clear()
        elif tag == 'tag' and etree.QName(el).namespace == NS['wp']:
            slug = el.findtext('wp:tag_slug', namespaces=NS)
            tags[slug] = html.unescape(el.findtext('wp:tag_name', namespaces=NS) or slug)
            el.clear()
        elif tag == 'item':
            if el.findtext('wp:post_type', namespaces=NS) == 'post' and el.findtext('wp:status', namespaces=NS) == 'publish':
                slugs.add(el.findtext('wp:post_name', namespaces=NS))
            el.clear()

    cleaner = Cleaner(slugs, set(cats), set(tags), set(authors))
    by_year = defaultdict(list)
    used_cats, used_tags, used_authors = Counter(), Counter(), Counter()
    thin = 0
    n = 0

    for ev, el in etree.iterparse(str(SRC), events=('end',), tag='item', recover=True, huge_tree=True):
        if el.findtext('wp:post_type', namespaces=NS) != 'post' or el.findtext('wp:status', namespaces=NS) != 'publish':
            el.clear()
            continue
        slug = el.findtext('wp:post_name', namespaces=NS)
        link = el.findtext('link') or ''
        path_slug = [x for x in urlparse(link).path.split('/') if x]
        if path_slug and path_slug[-1] != slug:
            cleaner.stats['slug differs from link'] += 1
            slug = path_slug[-1]
        body = cleaner.clean(el.findtext('content:encoded', namespaces=NS) or '')
        plain = text_of(body)
        if len(plain) < 60:
            thin += 1
        c = [x.get('nicename') for x in el.findall('category') if x.get('domain') == 'category']
        g = [x.get('nicename') for x in el.findall('category') if x.get('domain') == 'post_tag' and not x.get('nicename', '').startswith('post-format-')]
        a = el.findtext('dc:creator', namespaces=NS)
        date = el.findtext('wp:post_date_gmt', namespaces=NS)
        if not date or date.startswith('0000'):
            date = el.findtext('wp:post_date', namespaces=NS)
        mod = el.findtext('wp:post_modified_gmt', namespaces=NS) or date
        title = html.unescape(re.sub(r'\s+', ' ', el.findtext('title') or '').strip()) or slug.replace('-', ' ').capitalize()
        excerpt = plain[:220].rsplit(' ', 1)[0] + '…' if len(plain) > 220 else plain
        used_cats.update(c)
        used_tags.update(g)
        used_authors[a] += 1
        by_year[date[:4]].append({
            's': slug, 't': title, 'd': date.replace(' ', 'T') + 'Z', 'm': mod.replace(' ', 'T') + 'Z',
            'a': a, 'c': c, 'g': g, 'e': excerpt, 'h': body, 'w': len(plain.split()),
        })
        el.clear()
        n += 1
        if limit and n >= limit:
            break

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('posts-*.json.gz'):
        old.unlink()
    total = 0
    for year, posts in sorted(by_year.items()):
        posts.sort(key=lambda p: p['d'])
        with gzip.open(OUT / f'posts-{year}.json.gz', 'wt', encoding='utf-8', compresslevel=9) as f:
            json.dump(posts, f, ensure_ascii=False, separators=(',', ':'))
        total += len(posts)
    meta = {
        'categories': {k: v for k, v in cats.items() if k in used_cats},
        'tags': {k: v for k, v in tags.items() if k in used_tags},
        'authors': {k: v for k, v in authors.items() if k in used_authors},
    }
    # Tags and categories used on posts but missing from the header still need names.
    for k in used_cats:
        meta['categories'].setdefault(k, {'name': k.replace('-', ' ').title(), 'parent': ''})
    for k in used_tags:
        meta['tags'].setdefault(k, k.replace('-', ' '))
    for k in used_authors:
        meta['authors'].setdefault(k, k)
    with open(OUT / 'meta.json', 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, separators=(',', ':'))

    print(f'posts written: {total}  (thin, under 60 chars of text: {thin})')
    for k, v in cleaner.stats.most_common():
        print(f'  {k}: {v}')
    print('files:', sorted((p.name, p.stat().st_size // 1024) for p in OUT.iterdir()))


if __name__ == '__main__':
    main()
