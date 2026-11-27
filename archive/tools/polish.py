"""
Second pass over the cleaned archive data (run after clean.py).

Catches what the first pass can't see: image tags WordPress had already
saved broken (so they parsed as text), bare media URLs inside paragraphs,
"see photos below" sentences without a full stop before them, and photo
labels in headlines like "[PHOTOS]".
"""

import gzip
import json
import re
from pathlib import Path

DATA = Path('/home/claude/talkglitz-archive/data')

MEDIA = r'(?:wp-content|files\.talkglitz\.tv|\.jpe?g|\.png|\.gif|\.webp|\.mp3|\.mp4|\.m4a)'
BROKEN_TAG = re.compile(
    r'(?:&lt;\s*/?\s*(?:img|a)?\s*)?(?:\b(?:img|a)\s+)?\b(?:src|href)="[^"<]*?' + MEDIA + r'[^"<]*"[^<]*?(?:/?\s*&gt;)',
    re.I,
)
STRAY_LT = re.compile(r'\s*&lt;\s*(?=</(?:p|li|h\d|blockquote)>)')
BARE_MEDIA_URL = re.compile(r'(?:https?:)?//\S*' + MEDIA + r'\S*', re.I)
URL_ONLY_P = re.compile(r'<p>\s*(https?://[^\s<]+)\s*</p>')
EMPTY_P = re.compile(r'<p>(?:\s|<br>|&nbsp;)*</p>')

MEDIA_WORD = r'(?:photos?|pics?|pictures?|images?|snaps?|shots?|slides?|gallery|video|clip|audio|song|track|music|mp3|ep|album)'
VERB = r'(?:see|check|view|watch|swipe|scroll|listen|download|stream|enjoy|get|hear|grab|cop)'
# A pointer sentence: the verb comes within its first few words, and it ends by pointing below/above.
POINTER_SENT = re.compile(
    r'^\W*(?:\w+\W+){0,4}?(?:' + VERB + r'\b.{0,70}?\b(?:below|above)\b|' + MEDIA_WORD + r'\b.{0,40}?\b(?:below|above)\b)\W*$',
    re.I | re.S,
)
SPLIT = re.compile(r'((?<=[.!?;:])\s+|\s{2,}|\u00a0+)')


def strip_pointers(text: str) -> str:
    parts = SPLIT.split(text)
    out = []
    i = 0
    while i < len(parts):
        seg = parts[i]
        sep = parts[i + 1] if i + 1 < len(parts) else ''
        if seg.strip() and len(seg) <= 140 and POINTER_SENT.match(seg.strip()):
            # Drop the sentence. If what's left now ends mid-air, close it with a full stop.
            if out:
                prev = ''.join(out).rstrip()
                if prev and prev[-1].isalnum():
                    out = [prev + '.']
                if not out[-1].endswith(' '):
                    out.append(' ')
        else:
            out.append(seg + sep)
        i += 2
    # Keep the text's own leading/trailing spaces: they separate it from the next tag.
    return ''.join(out)


def POINTER_SUB(h: str) -> str:
    """Apply strip_pointers to the text between tags only."""
    return re.sub(r'(?<=>)([^<]+)(?=<)', lambda m: strip_pointers(m.group(1)), '>' + h + '<')[1:-1]


# Headline labels for pictures that are no longer on the page.
TITLE_PHOTO = re.compile(
    r'\s*[\[(]\s*(?:(?:new|more|exclusive|official|hot|lovely|cute|beautiful|stunning|first)\s+)?'
    r'(?:photos?|pics?|pictures?|pictured|images?|snaps?|photoshoot)\s*[\])]',
    re.I,
)
TITLE_PHOTO_COMBO = re.compile(r'[\[(]\s*(?:photos?|pics?|pictures?)\s*(?:\+|&|and)\s*(videos?)\s*[\])]', re.I)
TITLE_PHOTO_TAIL = re.compile(r'\s*[-–—:,|]?\s*\(?\s*(?:see|view|check out)\s+(?:the\s+|more\s+|her\s+|his\s+|their\s+)?(?:new\s+)?(?:photos?|pics?|pictures?|images?)\s*\)?\s*$', re.I)


def polish_body(h: str, stats: dict) -> str:
    before = h
    h = BROKEN_TAG.sub('', h)
    # Tail ends of broken tags: 'name.jpg"&gt;'
    h = re.sub(r'[^\s<>"]*\.(?:jpe?g|png|gif|webp|mp3|mp4|m4a)"\s*/?&gt;', '', h, flags=re.I)
    # Leftover download labels for files that no longer exist, e.g. "Feel Good Mp3".
    h = re.sub(r'<p>(?:\s|<[^>]+>)*[^<]{0,90}?\b(?:mp3|mp4|download(?: now| here)?)(?:\s|<[^>]+>)*</p>', '', h, flags=re.I)
    h = URL_ONLY_P.sub(lambda m: '' if re.search(MEDIA, m.group(1), re.I) else m.group(0), h)
    h = BARE_MEDIA_URL.sub('', h)
    h = POINTER_SUB(h)
    h = STRAY_LT.sub('', h)
    h = re.sub(r'(?:<br>\s*){2,}(?=</p>)', '', h)
    h = re.sub(r'<p>\s*(?:<br>\s*)+', '<p>', h)
    h = EMPTY_P.sub('', h)
    h = re.sub(r'<(strong|em|b|i)>\s*</\1>', '', h)
    # Bold/italic words typed hard against the next word in WordPress ("mum<strong>Laila</strong>said").
    h = re.sub(r'(?<=[A-Za-z0-9])<(strong|em|b|i)>(?=[A-Za-z0-9"\'“‘])', r' <\1>', h)
    h = re.sub(r'(?<=[A-Za-z0-9.!?"\'”’])</(strong|em|b|i)>(?=[A-Za-z0-9])', r'</\1> ', h)
    h = EMPTY_P.sub('', h)
    if h != before:
        stats['bodies touched'] += 1
    return h.strip()


def polish_title(t: str, stats: dict) -> str:
    before = t
    t = TITLE_PHOTO_COMBO.sub(lambda m: f'[{m.group(1).upper()}]', t)
    t = TITLE_PHOTO.sub('', t)
    t = TITLE_PHOTO_TAIL.sub('', t)
    t = re.sub(r'\s{2,}', ' ', t).strip(' -–—:,|')
    if t != before:
        stats['titles cleaned'] += 1
    return t or before


def text_len(h: str) -> int:
    return len(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', h)).strip().split())


def main():
    stats = {'bodies touched': 0, 'titles cleaned': 0}
    for f in sorted(DATA.glob('posts-*.json.gz')):
        posts = json.load(gzip.open(f, 'rt', encoding='utf-8'))
        for p in posts:
            p['h'] = polish_body(p['h'], stats)
            p['t'] = polish_title(p['t'], stats)
            if p['e']:
                p['e'] = re.sub(r'\s+', ' ', BARE_MEDIA_URL.sub('', strip_pointers(p['e']))).strip()
            p['w'] = text_len(p['h'])
        with gzip.open(f, 'wt', encoding='utf-8', compresslevel=9) as out:
            json.dump(posts, out, ensure_ascii=False, separators=(',', ':'))
    print(stats)


if __name__ == '__main__':
    main()
