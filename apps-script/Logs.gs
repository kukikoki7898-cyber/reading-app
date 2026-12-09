/**
 * 학생 화면이 부르는 함수: 첫 화면, 필독 목록, 기록 저장, 신고.
 * google.script.run으로 부를 수 있는 함수는 이름 끝에 _가 없다. 모두 서버에서 다시 검사한다.
 */

var STATUSES_ = ['읽는 중', '다 읽었어요', '그만 읽었어요'];
var SCOPES_ = ['나와 선생님', '우리 학교'];

function api_bootstrap(forceSimple) {
  var cfg = config_(), tax = taxonomy_();
  var res = {
    appName: cfg.appName, school: cfg.schoolName, year: cfg.year,
    classesPerGrade: cfg.classesPerGrade, maxNumber: cfg.maxNumber, maxComment: cfg.maxComment, recCount: cfg.recCount,
    taxonomy: {
      topics: tax.topics.map(function (t) { return { name: t.name, color: t.color, icon: t.icon, words: t.words }; }),
      types: tax.types, activities: tax.activities
    },
    mode: 'simple'
  };
  if (forceSimple) return res;
  var who = whoAmI_();
  if (who.role === '학생') {
    if (!who.consent) {
      res.notice = '보호자 동의가 아직 확인되지 않아 간편 기록으로 들어왔어요. 담임 선생님께 말씀드려 주세요.';
      return res;
    }
    res.mode = 'login';
    res.me = { name: who.name, grade: who.grade, cls: who.cls, num: who.num };
    var logs = myLogRows_(who.email, cfg.year);
    res.myLogs = logs.map(logOut_);
    res.list = gradeList_(who.grade, logs);
    res.recs = currentRecs_(who.email);
    if (!res.recs.length) res.recs = computeRecsFor_(who.email);
  } else if (STAFF_ROLES_.indexOf(who.role) >= 0) {
    res.staff = true;
  }
  return res;
}

/** 이번 학년도에 공개된 그 학년 필독 목록. */
function api_gradeList(grade) {
  var g = Number(grade);
  if (!(g >= 1 && g <= 6)) throw new Error('학년을 골라 주세요.');
  var me = loginStudent_();
  var logs = me ? myLogRows_(me.email, config_().year) : [];
  return gradeList_(g, logs);
}

function gradeList_(grade, myLogs) {
  var cfg = config_();
  var lists = rows_('필독 목록').filter(function (l) {
    return Number(l['공개 학년도']) === cfg.year && Number(l['학년']) === Number(grade) && String(l['상태']) === '공개';
  }).sort(function (a, b) { return Number(b['버전']) - Number(a['버전']); });
  if (!lists.length) return { grade: grade, published: false, books: [] };
  var listId = String(lists[0]['목록 ID']);
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  var read = {};
  (myLogs || []).forEach(function (r) { read[String(r['책 ID'])] = String(r['상태']); });
  var items = rows_('필독 목록 도서').filter(function (i) { return String(i['목록 ID']) === listId && yes_(i['포함']); })
    .sort(function (a, b) { return Number(a['순위']) - Number(b['순위']); });
  return {
    grade: grade, published: true, listId: listId,
    books: items.filter(function (i) { return cat[String(i['책 ID'])]; }).map(function (i) {
      var b = bookOut_(cat[String(i['책 ID'])]);
      b.status = read[b.id] || '';
      b.teacherPick = String(i['출처']) === '교사 추가';
      return b;
    })
  };
}

function myLogRows_(email, year) {
  return rows_('독서 기록').filter(function (r) {
    return String(r['학생 키']).toLowerCase() === email && (!year || Number(r['학년도']) === Number(year));
  });
}

function logOut_(r) {
  return {
    id: String(r['기록 ID']), bookId: String(r['책 ID']), title: String(r['제목']), status: String(r['상태']),
    finishedOn: dateStr_(r['완독일']), rating: Number(r['별점']) || null, comment: String(r['한 줄 감상'] || ''),
    words: splitList_(r['아이 말']), type: String(r['책의 종류'] || ''), acts: splitList_(r['활동']),
    recommend: yes_(r['후배 추천']), reason: String(r['추천 이유'] || ''), scope: String(r['공개 범위'] || '')
  };
}

/**
 * 기록 저장. 학생 1명·책 1권당 1건이라 같은 책을 다시 저장하면 고쳐 쓴다.
 * p = {mode:'login'|'simple', who:{grade,cls,num}, bookId, status, finishedOn, rating, comment,
 *      words:[], type, acts:[], recommend, reason, scope}
 */
function api_saveLog(p) {
  p = p || {};
  var cfg = config_(), tax = taxonomy_();

  // 1. 누구의 기록인가
  var student = null, key, grade, cls, num, mode;
  if (p.mode === 'login') {
    student = loginStudent_();
    if (!student || !student.consent) throw new Error('로그인 정보를 확인하지 못했어요. 간편 기록으로 다시 들어와 주세요.');
    mode = '로그인'; key = student.email; grade = student.grade; cls = student.cls; num = student.num;
  } else {
    var w = p.who || {};
    grade = Number(w.grade); cls = Number(w.cls); num = Number(w.num);
    if (!(grade >= 1 && grade <= 6)) throw new Error('학년을 골라 주세요.');
    if (!(cls >= 1 && cls <= cfg.classesPerGrade[grade - 1])) throw new Error('반을 골라 주세요.');
    if (!(num >= 1 && num <= cfg.maxNumber)) throw new Error('번호를 골라 주세요.');
    mode = '간편'; key = '간편:' + cfg.year + '-' + grade + '-' + cls + '-' + num;
  }

  // 2. 고른 값 검사
  var status = String(p.status || '');
  if (STATUSES_.indexOf(status) < 0) throw new Error('다 읽었는지 골라 주세요.');
  var rating = p.rating ? Math.round(Number(p.rating)) : '';
  if (rating !== '' && !(rating >= 1 && rating <= 5)) rating = '';
  var comment = String(p.comment || '').trim();
  if (comment.length > cfg.maxComment) throw new Error('한 줄 감상은 ' + cfg.maxComment + '자까지 쓸 수 있어요.');
  if (rating === '' && !comment) throw new Error('별점을 고르거나 한 줄 감상을 써 주세요.');
  var allWords = Object.keys(tax.wordTopic);
  var words = (p.words || []).map(String).filter(function (x) { return allWords.indexOf(x) >= 0; }).slice(0, 2);
  if (!words.length) throw new Error('이 책이 어떤 이야기인지 골라 주세요.');
  var typeNames = tax.types.map(function (x) { return x.name; });
  if (typeNames.indexOf(p.type) < 0) throw new Error('책의 종류를 골라 주세요.');
  var actNames = tax.activities.map(function (x) { return x.name; });
  var acts = (p.acts || []).map(String).filter(function (x) { return actNames.indexOf(x) >= 0; });
  if (!acts.length) throw new Error('책을 읽고 한 활동을 골라 주세요.');
  var recommend = !!p.recommend && status === '다 읽었어요';
  var reason = recommend ? String(p.reason || '').trim().slice(0, cfg.maxComment) : '';
  var scope = SCOPES_.indexOf(p.scope) >= 0 ? p.scope : '나와 선생님';
  var banned = cfg.banned.filter(function (b) { return b && (norm_(comment).indexOf(b) >= 0 || norm_(reason).indexOf(b) >= 0); });
  if (banned.length) throw new Error('고운 말로 다시 써 줄래요?');
  var finishedOn = '';
  if (status === '다 읽었어요') {
    var d = new Date();
    if (p.finishedOn === 'yesterday') d.setDate(d.getDate() - 1);
    if (p.finishedOn === 'earlier') d.setDate(d.getDate() - 7);
    finishedOn = /^\d{4}-\d{2}-\d{2}$/.test(p.finishedOn) ? p.finishedOn :
      Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    // 3. 간편 기록 주소: 1분 저장 한도
    if (mode === '간편') {
      var cache = CacheService.getScriptCache();
      var bucket = 'rl:' + Math.floor(Date.now() / 60000);
      var count = Number(cache.get(bucket) || 0) + 1;
      if (count > cfg.minuteLimit) throw new Error('지금 저장하는 친구가 많아요. 1분 뒤에 다시 눌러 주세요.');
      cache.put(bucket, String(count), 120);
    }

    var book = rows_('책').filter(function (b) { return String(b['책 ID']) === String(p.bookId); })[0];
    if (!book) throw new Error('책을 찾을 수 없어요.');
    var bookId = String(book['책 ID']), title = String(book['제목']);

    var t = table_('독서 기록');
    var mine = t.rows.filter(function (r) { return String(r['학생 키']).toLowerCase() === String(key).toLowerCase(); });
    var existing = mine.filter(function (r) { return String(r['책 ID']) === bookId && Number(r['학년도']) === cfg.year; })[0];
    var today = today_();
    if (!existing) {
      var todayCount = mine.filter(function (r) { return dateStr_(r['저장 시각']) === today; }).length;
      if (todayCount >= cfg.dailyLimit) throw new Error('오늘은 ' + cfg.dailyLimit + '권까지 기록할 수 있어요. 내일 또 기록해 주세요.');
    }

    var log = existing || { '기록 ID': nextId_(t.rows, '기록 ID', 'L') };
    log['저장 시각'] = now_();
    log['학년도'] = cfg.year;
    log['접속 방식'] = mode;
    log['학생 키'] = key;
    log['학년'] = grade; log['반'] = cls; log['번호'] = num || '';
    log['책 ID'] = bookId; log['제목'] = title;
    log['상태'] = status; log['완독일'] = finishedOn; log['별점'] = rating; log['한 줄 감상'] = comment;
    log['아이 말'] = words.join(', ');
    log['관심 주제'] = words.map(function (x) { return tax.wordTopic[x]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(', ');
    log['책의 종류'] = p.type; log['활동'] = acts.join(', ');
    log['후배 추천'] = recommend ? 'Y' : ''; log['추천 이유'] = reason; log['공개 범위'] = scope;
    if (log['숨김'] === undefined) log['숨김'] = '';

    if (existing) writeRow_(t, log); else append_('독서 기록', [log]);
    seedClassification_(bookId, title, log);

    var res = { ok: true, logId: log['기록 ID'], updated: !!existing, title: title };
    if (mode === '로그인') {
      markRecRead_(key, bookId);
      res.recs = computeRecsFor_(key);
      res.myLogs = myLogRows_(key, cfg.year).map(logOut_);
    }
    return res;
  } finally {
    lock.releaseLock();
  }
}

/** 선배 추천 이유나 친구 감상을 신고한다. */
function api_report(logId, reason, who) {
  var log = rows_('독서 기록').filter(function (r) { return String(r['기록 ID']) === String(logId); })[0];
  if (!log) throw new Error('신고할 글을 찾지 못했어요.');
  var me = loginStudent_();
  var reporter = me ? me.email : ('간편:' + [who && who.grade, who && who.cls, who && who.num].join('-'));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var t = table_('신고');
    var dup = t.rows.some(function (r) { return String(r['기록 ID']) === String(logId) && String(r['신고자']) === reporter; });
    if (dup) return { ok: true };
    append_('신고', [{
      '신고 ID': nextId_(t.rows, '신고 ID', 'R'), '시각': now_(), '신고자': reporter, '기록 ID': String(logId),
      '사유': String(reason || '기타').slice(0, 50), '처리 상태': '접수'
    }]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
