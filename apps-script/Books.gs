/**
 * 책 찾기, 책 정보, 외부 도서 API, 책 분류 자동 갱신.
 */

/** 책 탭 + 책 분류 탭을 합친 목록. */
function catalog_() {
  var tax = taxonomy_();
  var cls = {};
  rows_('책 분류').forEach(function (c) { cls[String(c['책 ID'])] = c; });
  return rows_('책').filter(function (b) { return b['책 ID']; }).map(function (b) {
    var id = String(b['책 ID']);
    var c = cls[id] || {};
    var word = String(c['대표 아이 말'] || '').trim();
    return {
      id: id,
      isbn: String(b['ISBN'] || ''),
      title: String(b['제목'] || ''),
      author: String(b['저자'] || ''),
      publisher: String(b['출판사'] || ''),
      cover: String(b['표지 URL'] || ''),
      pages: Number(b['쪽수']) || null,
      word: word,
      topic: String(c['대표 관심 주제'] || tax.wordTopic[word] || ''),
      also: splitList_(c['함께 볼 아이 말']),
      type: String(c['책의 종류'] || ''),
      acts: splitList_(c['활동']),
      keys: splitList_(c['함께 찾을 말']),
      gmin: Number(c['추천 학년 최소']) || null,
      gmax: Number(c['추천 학년 최대']) || null
    };
  });
}

/** 클라이언트에 보내는 책 모양(검색용 키는 뺀다). */
function bookOut_(b) {
  return { id: b.id, title: b.title, author: b.author, publisher: b.publisher, cover: b.cover, isbn: b.isbn,
    word: b.word, topic: b.topic, also: b.also, type: b.type, acts: b.acts, gmin: b.gmin, gmax: b.gmax };
}

/**
 * 책 찾기. f = {q, topic, word, type, activity}
 * 아이 말, 교과서 용어, 함께 찾을 말, 제목, 저자, ISBN 어느 쪽으로도 같은 책을 찾는다.
 * 주제·종류·활동 거르기는 고르는 순서와 상관없이 같은 결과를 준다.
 */
function api_search(f) {
  f = f || {};
  var tax = taxonomy_();
  var q = norm_(f.q);
  var digits = String(f.q || '').replace(/[^0-9Xx]/g, '');
  var hitWords = {}, hitTopics = {};
  if (q) {
    tax.topics.forEach(function (t) {
      if (norm_(t.name).indexOf(q) >= 0) hitTopics[t.name] = true;
      t.words.forEach(function (w) {
        var nw = norm_(w);
        if (nw.indexOf(q) >= 0 || (q.length >= 2 && q.indexOf(nw) >= 0)) hitWords[w] = true;
      });
    });
    tax.terms.forEach(function (t) {
      var nt = norm_(t.term);
      if (nt && (nt.indexOf(q) >= 0 || q.indexOf(nt) >= 0)) hitWords[t.word] = true;
    });
  }
  var out = [];
  catalog_().forEach(function (b) {
    var words = [b.word].concat(b.also);
    if (f.topic && b.topic !== f.topic && !words.some(function (w) { return tax.wordTopic[w] === f.topic; })) return;
    if (f.word && words.indexOf(f.word) < 0) return;
    if (f.type && b.type !== f.type) return;
    if (f.activity && b.acts.indexOf(f.activity) < 0) return;
    var score = 0;
    if (q) {
      var nt = norm_(b.title);
      if (nt === q) score += 10; else if (nt.indexOf(q) === 0) score += 6; else if (nt.indexOf(q) >= 0) score += 4;
      if (norm_(b.author).indexOf(q) >= 0) score += 2;
      if (digits.length >= 10 && b.isbn.replace(/[^0-9Xx]/g, '') === digits) score += 10;
      if (words.some(function (w) { return hitWords[w]; })) score += 3;
      if (hitTopics[b.topic]) score += 2;
      if (b.keys.some(function (k) { var nk = norm_(k); return nk.indexOf(q) >= 0 || q.indexOf(nk) >= 0; })) score += 3;
      if (!score) return;
    }
    out.push({ b: b, s: score });
  });
  out.sort(function (a, b) { return b.s - a.s || a.b.title.localeCompare(b.b.title, 'ko'); });
  return out.slice(0, 60).map(function (x) { return bookOut_(x.b); });
}

/**
 * 책 한 권의 자세한 정보.
 * 선배 추천 이유(지난 학년도, 이름 없이)와 '우리 학교'로 공개한 친구 감상을 함께 준다.
 */
function api_bookDetail(bookId, viewerGrade) {
  var cfg = config_();
  var b = catalog_().filter(function (x) { return x.id === String(bookId); })[0];
  if (!b) throw new Error('책을 찾을 수 없어요.');
  var reasons = [], comments = [];
  var logs = rows_('독서 기록').filter(function (r) { return String(r['책 ID']) === b.id && !yes_(r['숨김']); });
  logs.forEach(function (r) {
    var y = Number(r['학년도']), g = Number(r['학년']);
    var ago = cfg.year - y;
    if (yes_(r['후배 추천']) && String(r['추천 이유']).trim() && ago >= 1) {
      reasons.push({ id: String(r['기록 ID']), text: String(r['추천 이유']), who: (ago === 1 ? '작년 ' : ago + '년 전 ') + g + '학년 선배', g: g, y: y });
    }
    if (String(r['공개 범위']) === '우리 학교' && String(r['한 줄 감상']).trim()) {
      comments.push({ id: String(r['기록 ID']), text: String(r['한 줄 감상']), who: g + '학년 친구', stars: Number(r['별점']) || null });
    }
  });
  var vg = Number(viewerGrade) || 0;
  reasons.sort(function (a, c) { return (c.g === vg) - (a.g === vg) || c.y - a.y; });
  return {
    book: bookOut_(b),
    readers: logs.length,
    reasons: reasons.slice(0, 6).map(function (r) { return { id: r.id, text: r.text, who: r.who }; }),
    comments: comments.slice(-6).reverse()
  };
}

/* ---------- 외부 도서 API ---------- */

/** 국립중앙도서관(ISBN)과 카카오(제목·ISBN)에서 찾는다. 키는 스크립트 속성에 둔다. */
function api_externalSearch(q) {
  q = String(q || '').trim();
  if (!q) return { items: [] };
  var props = PropertiesService.getScriptProperties();
  var kakao = props.getProperty('KAKAO_REST_KEY'), nl = props.getProperty('NL_CERT_KEY');
  if (!kakao && !nl) return { items: [], error: '도서 API 키가 아직 없어요. 제목과 지은이를 직접 적어 추가할 수 있어요.' };
  var digits = q.replace(/[^0-9Xx]/g, '');
  var isIsbn = digits.length === 10 || digits.length === 13;
  var items = [];
  try {
    if (isIsbn && nl) items = nlIsbn_(digits, nl);
    if (!items.length && kakao) items = kakaoSearch_(isIsbn ? digits : q, isIsbn ? 'isbn' : 'title', kakao);
  } catch (e) {
    return { items: [], error: '도서 정보를 가져오지 못했어요. 잠시 뒤 다시 해 보거나 직접 적어 주세요.' };
  }
  var have = {};
  rows_('책').forEach(function (b) { if (b['ISBN']) have[String(b['ISBN'])] = String(b['책 ID']); });
  items.forEach(function (it) { it.existingId = have[it.isbn] || ''; });
  return { items: items.slice(0, 10) };
}

function kakaoSearch_(query, target, key) {
  var url = 'https://dapi.kakao.com/v3/search/book?size=10&target=' + target + '&query=' + encodeURIComponent(query);
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'KakaoAK ' + key }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('kakao ' + res.getResponseCode());
  var data = JSON.parse(res.getContentText());
  return (data.documents || []).map(function (d) {
    var isbns = String(d.isbn || '').split(' ').filter(String);
    return {
      isbn: isbns.filter(function (s) { return s.length === 13; })[0] || isbns[0] || '',
      title: d.title || '', author: (d.authors || []).join(', '), publisher: d.publisher || '',
      cover: d.thumbnail || '', pages: null
    };
  });
}

function nlIsbn_(isbn, key) {
  var url = 'https://www.nl.go.kr/seoji/SearchApi.do?result_style=json&page_no=1&page_size=5&cert_key=' +
    encodeURIComponent(key) + '&isbn=' + encodeURIComponent(isbn);
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('nl ' + res.getResponseCode());
  var data = JSON.parse(res.getContentText());
  return (data.docs || []).map(function (d) {
    return {
      isbn: String(d.EA_ISBN || isbn), title: d.TITLE || '', author: d.AUTHOR || '', publisher: d.PUBLISHER || '',
      cover: d.TITLE_URL || '', pages: Number(String(d.PAGE || '').replace(/[^0-9]/g, '')) || null
    };
  });
}

/** 새 책 등록. 같은 ISBN이나 같은 제목·저자가 있으면 그 책 ID를 돌려준다. */
function api_addBook(book) {
  book = book || {};
  var title = String(book.title || '').trim().slice(0, 200);
  if (!title) throw new Error('책 제목이 필요해요.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = table_('책');
    var isbn = String(book.isbn || '').replace(/[^0-9Xx]/g, '');
    var found = t.rows.filter(function (r) {
      return (isbn && String(r['ISBN']).replace(/[^0-9Xx]/g, '') === isbn) ||
        (norm_(r['제목']) === norm_(title) && norm_(r['저자']) === norm_(book.author));
    })[0];
    if (found) return { id: String(found['책 ID']) };
    var id = nextId_(t.rows, '책 ID', 'B');
    append_('책', [{
      '책 ID': id, 'ISBN': isbn, '제목': title, '저자': String(book.author || '').slice(0, 100),
      '출판사': String(book.publisher || '').slice(0, 100), '표지 URL': /^https:\/\//.test(book.cover || '') ? book.cover : '',
      '쪽수': Number(book.pages) || '', '등록 방식': book.isbn ? '도서 API' : '직접 입력', '등록일': today_()
    }]);
    return { id: id };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 책 분류 자동 갱신 ---------- */

/**
 * 학생들이 고른 값으로 책 분류를 채운다.
 *  - 대표 아이 말: 가장 많이 고른 말 (PRD 결정 "다": 자동으로 정하고 사서가 바꿀 수 있음)
 *  - 함께 볼 아이 말: 2명 이상이 고른 다른 말
 *  - 책의 종류: 가장 많이 고른 종류, 활동: 30% 이상이 고른 활동
 *  - '사서가 고침'이 Y인 줄은 학생 선택 수만 고친다.
 */
function refreshClassification_() {
  var tax = taxonomy_();
  var books = {};
  rows_('책').forEach(function (b) { books[String(b['책 ID'])] = String(b['제목']); });
  var stats = {};
  rows_('독서 기록').forEach(function (r) {
    var id = String(r['책 ID']);
    if (!id || yes_(r['숨김'])) return;
    var s = stats[id] || (stats[id] = { n: 0, words: {}, types: {}, acts: {}, grades: {} });
    s.n++;
    splitList_(r['아이 말']).forEach(function (w) { s.words[w] = (s.words[w] || 0) + 1; });
    if (r['책의 종류']) s.types[r['책의 종류']] = (s.types[r['책의 종류']] || 0) + 1;
    splitList_(r['활동']).forEach(function (a) { s.acts[a] = (s.acts[a] || 0) + 1; });
    var g = Number(r['학년']); if (g) s.grades[g] = (s.grades[g] || 0) + 1;
  });
  var top = function (m) { return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || a.localeCompare(b, 'ko'); }); };
  var t = table_('책 분류');
  var byId = {};
  t.rows.forEach(function (r) { byId[String(r['책 ID'])] = r; });
  var added = [];
  Object.keys(stats).forEach(function (id) {
    var s = stats[id];
    var r = byId[id];
    if (!r) { r = { '책 ID': id }; added.push(r); }
    r['제목'] = books[id] || r['제목'] || '';
    var gs = Object.keys(s.grades).sort().map(function (g) { return g + '학년 ' + s.grades[g]; }).join(', ');
    r['학생 선택 수'] = s.n + '명 · ' + gs;
    if (yes_(r['사서가 고침'])) return;
    var words = top(s.words);
    if (words.length) {
      r['대표 아이 말'] = words[0];
      r['대표 관심 주제'] = tax.wordTopic[words[0]] || '';
      r['함께 볼 아이 말'] = words.slice(1).filter(function (w) { return s.words[w] >= 2; }).join(', ');
    }
    var types = top(s.types);
    if (types.length) r['책의 종류'] = types[0];
    var acts = top(s.acts).filter(function (a, i) { return i === 0 || s.acts[a] / s.n >= 0.3; });
    if (acts.length) r['활동'] = acts.join(', ');
  });
  t.rows = t.rows.concat(added);
  rewrite_(t);
}

/** 분류가 아직 없는 책을 처음 기록하면 그 기록으로 바로 분류를 만든다(검색에 바로 나오게). */
function seedClassification_(bookId, title, log) {
  var exists = rows_('책 분류').some(function (r) { return String(r['책 ID']) === bookId; });
  if (exists) return;
  var tax = taxonomy_();
  var words = splitList_(log['아이 말']);
  append_('책 분류', [{
    '책 ID': bookId, '제목': title, '대표 아이 말': words[0] || '', '대표 관심 주제': tax.wordTopic[words[0]] || '',
    '함께 볼 아이 말': '', '책의 종류': log['책의 종류'] || '', '활동': log['활동'] || '', '학생 선택 수': '1명'
  }]);
}
