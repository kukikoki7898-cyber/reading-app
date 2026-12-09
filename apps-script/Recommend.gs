/**
 * 로그인 학생 맞춤 추천 (PRD "맞춤 추천을 고르는 규칙").
 *  후보: 아직 기록하지 않았고, 추천 학년 범위에 내 학년이 들어가며, '관심 없어요'를 누르지 않은 책
 *  점수: 별점 4점 이상 준 책과 아이 말이 같으면 +3, 관심 주제만 같으면 +1
 *        책의 종류가 자주 고른 것과 같으면 +1, 활동이 같으면 +1
 *        우리 학년 필독 목록이면 +2, 선배·친구 추천이 많을수록 최대 +2
 *  넓히기: 마지막 1권은 아직 안 읽은 관심 주제에서
 *  기록이 적을 때: 필독 목록에서 추천
 */

function recCtx_() {
  var cfg = config_();
  var ctx = { cfg: cfg, today: today_() };
  ctx.cat = catalog_().filter(function (b) { return b.word; });
  ctx.byKey = {};
  ctx.recCount = {};
  var recSeen = {};
  rows_('독서 기록').forEach(function (r) {
    if (yes_(r['숨김'])) return;
    var k = String(r['학생 키']).toLowerCase();
    (ctx.byKey[k] = ctx.byKey[k] || []).push(r);
    var id = String(r['책 ID']);
    if (yes_(r['후배 추천']) && !recSeen[id + '|' + k]) {
      recSeen[id + '|' + k] = true;
      ctx.recCount[id] = (ctx.recCount[id] || 0) + 1;
    }
  });
  ctx.maxRec = Math.max.apply(null, [1].concat(Object.keys(ctx.recCount).map(function (k) { return ctx.recCount[k]; })));
  // 이번 학년도에 공개된 학년별 필독 목록
  var pub = {};
  rows_('필독 목록').forEach(function (l) {
    if (Number(l['공개 학년도']) !== cfg.year || String(l['상태']) !== '공개') return;
    var g = Number(l['학년']);
    if (!pub[g] || Number(l['버전']) > pub[g].v) pub[g] = { v: Number(l['버전']), id: String(l['목록 ID']) };
  });
  ctx.lists = {};
  var listToGrade = {};
  Object.keys(pub).forEach(function (g) { listToGrade[pub[g].id] = g; ctx.lists[g] = {}; });
  rows_('필독 목록 도서').forEach(function (i) {
    var g = listToGrade[String(i['목록 ID'])];
    if (g && yes_(i['포함'])) ctx.lists[g][String(i['책 ID'])] = true;
  });
  ctx.users = {};
  users_().forEach(function (u) { if (u.role === '학생' && u.email) ctx.users[u.email] = u; }); // 이메일 없는 명단 줄은 대시보드용
  return ctx;
}

/** 받침이 있으면 a, 없으면 b. */
function josa_(word, a, b) {
  var c = String(word).charCodeAt(String(word).length - 1);
  if (c < 0xAC00 || c > 0xD7A3) return a + '(' + b + ')';
  return (c - 0xAC00) % 28 ? a : b;
}

/** 한 학생에게 줄 추천 n권을 고른다(시트에 쓰지 않음). */
function pickRecs_(email, ctx, recRows) {
  var cfg = ctx.cfg, n = cfg.recCount;
  var u = ctx.users[email] || {};
  var grade = Number(u.grade) || 0;
  var mine = ctx.byKey[email] || [];
  var read = {};
  mine.forEach(function (r) { read[String(r['책 ID'])] = true; });
  var blocked = {}, tired = {};
  recRows.forEach(function (r) {
    if (String(r['학생 이메일']).toLowerCase() !== email) return;
    var id = String(r['책 ID']);
    if (String(r['반응']) === '관심 없어요') blocked[id] = true;
    if (Number(r['보여준 횟수']) >= 3 && daysBetween_(r['처음 보여준 날'], ctx.today) <= 14) tired[id] = true;
  });

  var likedWords = {}, readTopics = {}, typeCount = {}, myActs = {};
  mine.forEach(function (r) {
    var stars = Number(r['별점']) || 0;
    var liked = stars >= 4 || (!stars && yes_(r['후배 추천']));
    splitList_(r['아이 말']).forEach(function (w) { if (liked) likedWords[w] = true; });
    splitList_(r['관심 주제']).forEach(function (t) { readTopics[t] = true; });
    if (r['책의 종류']) typeCount[r['책의 종류']] = (typeCount[r['책의 종류']] || 0) + 1;
    splitList_(r['활동']).forEach(function (a) { if (a !== '읽기만 했어요') myActs[a] = true; });
  });
  var favType = Object.keys(typeCount).sort(function (a, b) { return typeCount[b] - typeCount[a]; })[0] || '';
  var listSet = ctx.lists[grade] || {};

  var cands = ctx.cat.filter(function (b) {
    if (read[b.id] || blocked[b.id]) return false;
    if (grade && b.gmin && grade < b.gmin) return false;
    if (grade && b.gmax && grade > b.gmax) return false;
    return true;
  });

  var LIST_REASON = '우리 학년 필독 도서예요';
  var scored = cands.map(function (b) {
    var parts = [];
    var words = [b.word].concat(b.also);
    var w = words.filter(function (x) { return likedWords[x]; })[0];
    if (w) parts.push([3, w + ' 책을 좋아해서']);
    else if (readTopics[b.topic]) parts.push([1, b.topic + ' 책을 좋아해서']);
    if (favType && b.type === favType) parts.push([1, b.type + josa_(b.type, '을', '를') + ' 자주 읽어서']);
    var a = b.acts.filter(function (x) { return myActs[x]; })[0];
    if (a) parts.push([1, a + josa_(a, '을', '를') + ' 좋아해서']);
    if (listSet[b.id]) parts.push([2, LIST_REASON]);
    var rc = ctx.recCount[b.id] || 0;
    if (rc) parts.push([2 * rc / ctx.maxRec, '선배들이 많이 추천했어요']);
    var score = parts.reduce(function (s, p) { return s + p[0]; }, 0) - (tired[b.id] ? 1 : 0);
    var best = parts.slice().sort(function (x, y) { return y[0] - x[0]; })[0];
    return { b: b, score: Math.round(score * 100) / 100, reason: best ? best[1] : '이런 책은 어때요?', rc: rc };
  });
  var order = function (x, y) { return y.score - x.score || y.rc - x.rc || x.b.title.localeCompare(y.b.title, 'ko'); };
  scored.sort(order);

  var picks = [];
  var take = function (s, reason) { picks.push({ id: s.b.id, title: s.b.title, score: s.score, reason: reason || s.reason }); };
  var taken = function (s) { return picks.some(function (p) { return p.id === s.b.id; }); };

  if (mine.length < cfg.recMinLogs) {
    scored.filter(function (s) { return listSet[s.b.id]; }).slice(0, n).forEach(function (s) { take(s, LIST_REASON); });
  } else {
    scored.slice(0, n - 1).forEach(function (s) { take(s); });
    var wide = scored.filter(function (s) { return !taken(s) && s.b.topic && !readTopics[s.b.topic]; })[0];
    if (wide) take(wide, '새로운 주제도 읽어 볼까?');
  }
  scored.forEach(function (s) { if (picks.length < n && !taken(s)) take(s); });
  return picks;
}

/** 고른 추천을 맞춤 추천 표(t)에 반영한다. 바뀐 줄을 돌려준다(_row 없는 줄은 새 줄). */
function applyRecs_(t, email, picks, today) {
  var changed = [];
  var mineRows = t.rows.filter(function (r) { return String(r['학생 이메일']).toLowerCase() === email; });
  mineRows.forEach(function (r) {
    if (String(r['현재 추천']) === 'Y') { r['현재 추천'] = ''; changed.push(r); }
  });
  picks.forEach(function (p, i) {
    var r = mineRows.filter(function (x) { return String(x['책 ID']) === p.id; })[0];
    if (!r) {
      r = { '학생 이메일': email, '책 ID': p.id, '처음 보여준 날': today, '보여준 횟수': 0, '반응': '' };
      t.rows.push(r);
    }
    r['제목'] = p.title; r['점수'] = p.score; r['이유'] = p.reason; r['순서'] = i + 1; r['현재 추천'] = 'Y';
    if (dateStr_(r['마지막 보여준 날']) !== today) r['보여준 횟수'] = (Number(r['보여준 횟수']) || 0) + 1;
    r['마지막 보여준 날'] = today;
    if (changed.indexOf(r) < 0) changed.push(r);
  });
  return changed;
}

/** 한 학생 추천을 새로 고르고 저장한 뒤 화면용 목록을 돌려준다. (호출하는 쪽에서 잠금) */
function computeRecsFor_(email) {
  email = String(email).toLowerCase();
  var ctx = recCtx_();
  var t = table_('맞춤 추천');
  var picks = pickRecs_(email, ctx, t.rows);
  var changed = applyRecs_(t, email, picks, ctx.today);
  var fresh = changed.filter(function (r) { return !r._row; });
  changed.filter(function (r) { return r._row; }).forEach(function (r) { writeRow_(t, r); });
  append_('맞춤 추천', fresh);
  return recsOut_(picks, ctx.cat);
}

function recsOut_(picks, cat) {
  var m = {};
  cat.forEach(function (b) { m[b.id] = b; });
  return picks.filter(function (p) { return m[p.id]; }).map(function (p) {
    var o = bookOut_(m[p.id]); o.reason = p.reason; return o;
  });
}

/** 지금 보여줄 추천(저장된 것). */
function currentRecs_(email) {
  var picks = rows_('맞춤 추천').filter(function (r) {
    return String(r['학생 이메일']).toLowerCase() === email && String(r['현재 추천']) === 'Y';
  }).sort(function (a, b) { return Number(a['순서']) - Number(b['순서']); })
    .map(function (r) { return { id: String(r['책 ID']), reason: String(r['이유']) }; });
  return picks.length ? recsOut_(picks, catalog_()) : [];
}

/** 학생이 '관심 없어요'를 누름. */
function api_recReaction(bookId, reaction) {
  var me = loginStudent_();
  if (!me) throw new Error('로그인한 학생만 쓸 수 있어요.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = table_('맞춤 추천');
    var r = t.rows.filter(function (x) { return String(x['학생 이메일']).toLowerCase() === me.email && String(x['책 ID']) === String(bookId); })[0];
    if (r) { r['반응'] = reaction === '관심 없어요' ? '관심 없어요' : ''; r['현재 추천'] = ''; writeRow_(t, r); }
    else append_('맞춤 추천', [{ '학생 이메일': me.email, '책 ID': String(bookId), '반응': '관심 없어요', '처음 보여준 날': today_() }]);
    return computeRecsFor_(me.email);
  } finally {
    lock.releaseLock();
  }
}

function api_myRecs() {
  var me = loginStudent_();
  if (!me) return [];
  return currentRecs_(me.email);
}

/** 추천받은 책을 기록하면 '읽음'으로 남긴다(맞춤 추천 읽음률 지표). */
function markRecRead_(email, bookId) {
  var t = table_('맞춤 추천');
  var r = t.rows.filter(function (x) { return String(x['학생 이메일']).toLowerCase() === email && String(x['책 ID']) === String(bookId); })[0];
  if (r && !r['반응']) { r['반응'] = '읽음'; writeRow_(t, r); }
}

/** 매일 밤: 로그인 학생 모두의 추천을 새로 고른다. */
function recomputeAllRecs_() {
  var ctx = recCtx_();
  var t = table_('맞춤 추천');
  Object.keys(ctx.users).forEach(function (email) {
    var u = ctx.users[email];
    if (!u.consent) return;
    applyRecs_(t, email, pickRecs_(email, ctx, t.rows), ctx.today);
  });
  rewrite_(t);
}
