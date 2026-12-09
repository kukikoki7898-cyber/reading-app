"""필독 목록 각 책을 알라딘에서 찾아 ISBN·책소개·분류·표지·쪽수를 모은다.
python3 test/lookup_aladin.py data/궁동초_필독목록_원본.tsv data/aladin.json"""
import sys, re, json, html, time, urllib.parse, urllib.request, csv
src, out = sys.argv[1], sys.argv[2]
UA = {'User-Agent': 'Mozilla/5.0'}
def get(url):
    for i in range(3):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25).read().decode('utf-8', 'ignore')
        except Exception as e:
            time.sleep(2 * (i + 1)); err = e
    raise err
def norm(s): return re.sub(r'[^0-9A-Za-z가-힣]', '', s or '').lower()
def short(title):
    t = re.sub(r'\s*\d+\s*[-,~]\s*\d+$', '', title)      # 시리즈 권수
    t = re.sub(r'\s*\d+\s*:.*$', '', t) if 'STOP' in t else t
    t = re.sub(r'\s+우리 민족의.*$', '', t)
    t = re.sub(r'\s+스톱!.*$', '', t)
    return t.strip()
def clean(s): return html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s))).strip()
rows = list(csv.DictReader(open(src, encoding='utf-8'), delimiter='\t'))
res = {}
try: res = json.load(open(out, encoding='utf-8'))
except Exception: pass
for r in rows:
    key = r['학년'] + '-' + r['순']
    if key in res and res[key].get('itemId'): continue
    title = short(r['도서명']); authors = [a.strip() for a in re.split(r'[,，]', r['지은이'])]
    q = title + ' ' + authors[0].split()[0] if len(title) < 12 else title
    s = get('https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=' + urllib.parse.quote(q))
    items = re.findall(r'<div class="ss_book_box".*?(?=<div class="ss_book_box"|$)', s, flags=re.S)
    if not items and len(title) < 12:
        s = get('https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=' + urllib.parse.quote(title))
        items = re.findall(r'<div class="ss_book_box".*?(?=<div class="ss_book_box"|$)', s, flags=re.S)
    best = None
    for idx, it in enumerate(items[:10]):
        line = clean(it); iid = re.search(r'wproduct\.aspx\?ItemId=(\d+)', it)
        if not iid or '[국내도서]' not in line: continue
        m = re.search(r'\[국내도서\]\s*(.*?)\s{2}(.*?)\|\s*(.*?)\s*\|\s*(\d{4})년', line)
        rt = m.group(1) if m else line[:80]
        sc = 0
        if norm(title) and norm(title) in norm(rt): sc += 5
        if norm(rt).startswith(norm(title)[:6]): sc += 2
        if any(norm(a.split()[-1])[:3] and norm(a.split()[-1])[:3] in norm(line) for a in authors): sc += 3
        if norm(r['출판사'])[:3] and norm(r['출판사'])[:3] in norm(line): sc += 3
        sp = re.search(r'세일즈포인트\s*:\s*([\d,]+)', line)
        sales = int(sp.group(1).replace(',', '')) if sp else 0
        cand = (sc, sales, -idx, iid.group(1), rt, line[:260])
        if not best or cand[:3] > best[:3]: best = cand
    if not best:
        res[key] = {'grade': r['학년'], 'n': r['순'], 'query': q, 'found': False}; print(key, 'NOT FOUND', q); continue
    p = get('https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=' + best[3])
    g = lambda pat: (re.search(pat, p) or [None, ''])[1]
    cats = [clean(c) for c in re.findall(r'<li>\s*(<a[^>]*CID=\d+.*?)</li>', p[p.find('ulCategory'):p.find('ulCategory') + 8000], flags=re.S)]
    pages = g(r'(\d{2,4})쪽')
    res[key] = {'grade': r['학년'], 'n': r['순'], 'query': q, 'found': True, 'score': best[0], 'itemId': best[3], 'aladinTitle': clean(best[4]),
                'line': best[5], 'isbn': g(r'ISBN : (\d{13})'), 'desc': html.unescape(g(r'og:description" content="([^"]*)"')),
                'cover': g(r'og:image" content="([^"]*)"'), 'pages': pages, 'cats': [re.sub(r'\s*접기$', '', c) for c in cats][:4]}
    print(key, best[0], best[4][:40], '|', res[key]['isbn'])
    json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    time.sleep(0.4)
json.dump(res, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
