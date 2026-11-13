"""Strip HTML that WordPress saved inside some 2016-17 headlines."""
import gzip, html, json, re
from pathlib import Path

def clean_title(t: str) -> str:
    t = html.unescape(t)
    t = re.sub(r'<[^>]*>', ' ', t)          # remove tags, leave a gap where they were
    t = t.replace('\xa0', ' ')
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s+([,.:;!?)])', r'\1', t)  # no space before punctuation
    t = re.sub(r'([:;,])(?=[A-Za-z])', r'\1 ', t)  # one space after a colon etc.
    t = re.sub(r'\(\s+', '(', t)
    return t

if __name__ == '__main__':
    n = 0
    for f in sorted(Path(__file__).resolve().parent.parent.joinpath('data').glob('posts-*.json.gz')):
        posts = json.load(gzip.open(f, 'rt', encoding='utf-8'))
        for p in posts:
            new = clean_title(p['t']) if re.search(r'<[^>]+>|&[#\w]+;|\xa0', p['t']) else p['t']
            if new != p['t']:
                p['t'] = new; n += 1
        with gzip.open(f, 'wt', encoding='utf-8', compresslevel=9) as out:
            json.dump(posts, out, ensure_ascii=False, separators=(',', ':'))
    print('titles fixed:', n)
