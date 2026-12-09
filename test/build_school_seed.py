"""궁동초 필독 목록 표(data/)로 apps-script/SeedBooks.gs와 data/궁동초_필독목록.tsv를 만든다.

입력
  data/궁동초_필독목록_원본.tsv  학교가 배포한 목록(학년, 순, 도서명, 지은이, 출판사) 그대로
  data/aladin.json              test/lookup_aladin.py가 알라딘에서 찾은 책 정보
  data/궁동초_분류.tsv           알라딘 책 소개를 읽고 정한 앱 분류(아이 말, 종류, 함께 찾을 말)
실행
  python3 test/build_school_seed.py
"""
import csv, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = lambda *p: os.path.join(ROOT, *p)

raw = list(csv.DictReader(open(D('data', '궁동초_필독목록_원본.tsv'), encoding='utf-8'), delimiter='\t'))
ala = json.load(open(D('data', 'aladin.json'), encoding='utf-8'))
cls = {r['번호']: r for r in csv.DictReader(open(D('data', '궁동초_분류.tsv'), encoding='utf-8'), delimiter='\t')}

# 앱의 아이 말 → 관심 주제 (Schema.gs와 같아야 한다)
schema = open(D('apps-script', 'Schema.gs'), encoding='utf-8').read()
block = schema[schema.index('var t = {'):schema.index('};', schema.index('var t = {'))]
WORD_TOPIC = {}
for topic, words in re.findall(r'"([^"]+)":\s*\[([^\]]*)\]', block):
    for w in re.findall(r'"([^"]+)"', words):
        WORD_TOPIC[w] = topic
TYPES = ['그림책', '동화·소설', '시·동시', '만화', '지식책', '도감', '활동책']

# 알라딘 검색 줄에서 저자·출판사를 못 읽은 책(판을 직접 골랐다)
MANUAL = {
    '1-25': ('최숙희', '책읽는곰'),
    '5-5': ('쥘 베른', '아이세움'),
    '5-19': ('히로시마 레이코', '길벗스쿨'),
}
PUBLISHER_FIX = {'Storybowl(스토리보울)': '스토리보울'}

# 확인이 필요한 책: 사서·담임에게 보여 줄 메모
NOTES = {
    '3-9': '학교 목록의 지은이(안데르센)·출판사(햇살과나무꾼)와 같은 책이 없어 같은 제목의 젠 왕 그래픽 노블(비룡소, 288쪽)로 넣었어요. 출판사는 5–6학년 이상을 권해요. 목록을 확인해 주세요.',
    '5-1': '청소년 소설(창비청소년문학상). 가정 안의 폭력 등 무거운 내용이 있어요.',
    '5-18': '청소년 소설(바른북스). 무거운 내용이라 5학년에게 맞는지 확인해 주세요.',
    '6-6': '청소년 소설(창비청소년문학상). 폭력 장면이 있어요.',
    '6-8': '청소년 소설. 어린 시절 성폭력 피해를 다뤄요. 지도 계획과 함께 읽기를 권해요.',
    '6-10': '청소년 소설(자음과모음 청소년문학상).',
    '6-17': '청소년 시집(창비청소년시선).',
    '6-19': '청소년 자기계발서(정신과 전문의의 상담 글).',
    '5-10': '학교 목록은 1–3권. 앱에는 1권을 넣었어요.',
    '5-11': '학교 목록은 1–6권. 앱에는 1권을 넣었어요.',
    '5-14': '학교 목록은 1–3권. 앱에는 1권을 넣었어요.',
    '5-16': '학교 목록은 1–8권. 앱에는 1권을 넣었어요.',
    '5-19': '학교 목록은 1–20권. 앱에는 1권을 넣었어요.',
    '4-24': '학교 목록은 1–2권. 앱에는 1권을 넣었어요.',
    '5-12': '엘윈 브룩스 화이트 = E. B. 화이트.',
    '1-23': '2024년 스토리보울 새 판으로 넣었어요(예전 판: 책읽는곰).',
    '1-37': '2026년 10주년 리커버 판으로 넣었어요.',
}


def short_title(t):
    t = re.split(r'\s+ㅣ\s+|\s+\|\s+', t)[0]
    t = re.split(r'\s+-\s+', t)[0]
    t = re.sub(r'\s*\((양장|무선|반양장|보드북|리커버|개정판|[^)]*리커버[^)]*)\)\s*$', '', t)
    return t.strip()


def author_of(k, v):
    if k in MANUAL:
        return MANUAL[k]
    m = re.search(r'\[국내도서\]\s*(.*?)\s{2}(.*?)\|\s*(.*?)\s*\|\s*(\d{4})년', v['line'])
    people = re.sub(r'^(Choice)\s+', '', m.group(2).strip())
    names = []
    for group, role in re.findall(r'([^()]+?)\s*\(([^)]*)\)', people):
        if role not in ('지은이', '글', '원작', '글·그림'):
            continue
        for name in group.split(','):
            name = name.strip(' ,')
            if name and name not in names:
                names.append(name)
    pub = m.group(3).strip()
    pub = PUBLISHER_FIX.get(pub, re.sub(r'\s*\(.*\)\s*$', '', pub))
    return ', '.join(names), pub


def same(a, b):
    n = lambda s: re.sub(r'[^0-9A-Za-z가-힣]', '', s or '')
    return n(a) == n(b)


books, by_isbn, lists, rows, errors = [], {}, {}, [], []
for r in raw:
    g, n = int(r['학년']), int(r['순'])
    k = '%d-%d' % (g, n)
    v, c = ala[k], cls.get(k)
    if not c:
        errors.append(k + ': 분류 없음'); continue
    word, also = c['대표 아이 말'].strip(), [w.strip() for w in c['함께 볼 아이 말'].split(',') if w.strip()]
    for w in [word] + also:
        if w not in WORD_TOPIC: errors.append(k + ': 없는 아이 말 ' + w)
    if c['책의 종류'] not in TYPES: errors.append(k + ': 없는 종류 ' + c['책의 종류'])
    title = short_title(v['aladinTitle'])
    author, pub = author_of(k, v)
    isbn = v['isbn']
    if isbn in by_isbn:  # 두 학년 목록에 같은 책
        b = by_isbn[isbn]
        b['gmin'], b['gmax'] = min(b['gmin'], g), max(b['gmax'], g)
    else:
        b = {'isbn': isbn, 'title': title, 'author': author, 'publisher': pub, 'cover': v.get('cover') or '',
             'pages': int(v['pages']) if str(v.get('pages') or '').isdigit() else '',
             'word': word, 'also': also, 'type': c['책의 종류'],
             'keys': [x.strip() for x in c['함께 찾을 말'].split(',') if x.strip()], 'gmin': g, 'gmax': g}
        books.append(b); by_isbn[isbn] = b
    b['no'] = books.index(b) + 1
    lists.setdefault(g, []).append(b['no'])
    fixes = []
    if not same(title, r['도서명']): fixes.append('제목')
    if not same(author.split(',')[0], r['지은이'].split(',')[0].split('/')[0]): fixes.append('지은이')
    if not same(pub, r['출판사']): fixes.append('출판사')
    rows.append([g, n, title, r['도서명'], author, pub, isbn, b['pages'], WORD_TOPIC.get(word, ''), word, ', '.join(also),
                 c['책의 종류'], ', '.join(b['keys']), ' / '.join(v['cats'][:3]),
                 'https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=' + str(v['itemId']),
                 ('학교 목록과 다른 표기: ' + ', '.join(fixes) + '. ' if fixes else '') + NOTES.get(k, '')])

if errors:
    print('\n'.join(errors)); sys.exit(1)

with open(D('data', '궁동초_필독목록.tsv'), 'w', encoding='utf-8', newline='') as f:
    w = csv.writer(f, delimiter='\t', lineterminator='\n')
    w.writerow(['학년', '순', '제목(정식)', '학교 목록 표기', '저자', '출판사', 'ISBN', '쪽수', '대표 관심 주제', '대표 아이 말',
                '함께 볼 아이 말', '책의 종류', '함께 찾을 말', '알라딘 분류(앞 3개)', '알라딘 주소', '확인 메모'])
    w.writerows(rows)

js = lambda x: json.dumps(x, ensure_ascii=False)
out = ['/**',
       ' * 궁동초등학교 학년별 필독 목록(학교 배포 목록)과 그 책들의 정보·처음 분류.',
       ' * - 책 정보(정식 제목, 저자, 출판사, ISBN, 표지, 쪽수): 알라딘 검색 결과.',
       ' * - 분류(대표 아이 말, 함께 볼 아이 말, 종류, 함께 찾을 말): 알라딘 책 소개를 읽고 앱의 아이 말에 맞춘 처음 분류.',
       ' *   사서가 고침을 Y로 넣어 밤마다 도는 자동 분류가 덮어쓰지 않는다. 사서가 바꾸거나 Y를 지우면 학생 선택을 따른다.',
       ' * setup()이 비어 있는 탭(책, 책 분류, 필독 목록, 필독 목록 도서)에만 넣는다.',
       ' * 이 파일은 test/build_school_seed.py가 data/ 표로 만든다. 고칠 때는 data/궁동초_분류.tsv를 고치고 다시 만든다.',
       ' */',
       'var SCHOOL_NAME = ' + js('궁동초등학교') + ';',
       '',
       '// [ISBN, 제목, 저자, 출판사, 표지 URL, 쪽수, 대표 아이 말, 함께 볼 아이 말, 책의 종류, 함께 찾을 말, 추천 학년 최소, 추천 학년 최대]',
       'var SCHOOL_BOOKS = [']
out += ['  ' + js([b['isbn'], b['title'], b['author'], b['publisher'], b['cover'], b['pages'], b['word'], ', '.join(b['also']),
                   b['type'], ', '.join(b['keys']), b['gmin'], b['gmax']]) + (',' if i < len(books) - 1 else '')
        for i, b in enumerate(books)]
out += ['];', '',
        '// 학년별 필독 목록: SCHOOL_BOOKS의 순서 번호(1부터)를 학교 목록 순서대로',
        'var SCHOOL_LISTS = {']
out += ['  %d: %s%s' % (g, js(lists[g]), ',' if g != max(lists) else '') for g in sorted(lists)]
out += ['};', '', r'''/**
 * 학교 목록을 SEED에 채운다. 필독 목록은 year 학년도에 바로 '공개' 상태로 넣는다.
 * 책 ID는 B00001부터, 목록 ID는 '<학년도>-<학년>-v1'.
 */
function schoolSeed_(year) {
  var tax = {};
  SEED['아이 말'].forEach(function (r) { tax[r[1]] = r[0]; });
  var id = function (no) { return 'B' + String(no).padStart(5, '0'); };
  var stamp = year + '-03-02';
  var by = '학교 필독 목록(처음 넣은 값)';
  SEED['책'] = SCHOOL_BOOKS.map(function (b, i) {
    return [id(i + 1), b[0], b[1], b[2], b[3], b[4], b[5], '학교 필독 목록', stamp];
  });
  SEED['책 분류'] = SCHOOL_BOOKS.map(function (b, i) {
    return [id(i + 1), b[1], b[6], tax[b[6]] || '', b[7], b[8], '', b[9], b[10], b[11], 'Y', by, stamp, ''];
  });
  SEED['필독 목록'] = [];
  SEED['필독 목록 도서'] = [];
  Object.keys(SCHOOL_LISTS).forEach(function (g) {
    var listId = year + '-' + g + '-v1';
    SEED['필독 목록'].push([listId, '', year, Number(g), 1, '공개', by, stamp, by, stamp, stamp]);
    SCHOOL_LISTS[g].forEach(function (no, i) {
      var b = SCHOOL_BOOKS[no - 1];
      SEED['필독 목록 도서'].push([listId, i + 1, id(no), b[1], tax[b[6]] || '', b[8], '', '', '', '', '학교 목록', 'Y', '', '', '', '']);
    });
  });
}
''']
open(D('apps-script', 'SeedBooks.gs'), 'w', encoding='utf-8').write('\n'.join(out))
print('books', len(books), 'list rows', sum(len(v) for v in lists.values()), {g: len(v) for g, v in lists.items()})
