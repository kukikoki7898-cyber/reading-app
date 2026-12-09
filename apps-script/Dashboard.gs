/**
 * 교사 대시보드 (PRD F14).
 *   담임: 자기 반만 / 부장: 자기 학년 전체 / 사서·관리자: 모든 학년
 *   grade 0 = 전교, cls 0 = 학년 전체.
 * 학생은 '학년-반-번호'로 묶는다. 로그인 기록과 간편 기록을 한 학생으로 합친다.
 * 명단은 사용자 탭의 학생 줄(이메일이 없어도 됨)에서 온다. 명단이 없으면 미참여 학생은 '빠진 번호'로 짐작한다.
 */

var DASH_TARGETS_ = { threeBooks: 0.6, recommend: 0.3, topics: 4, recRead: 0.15 };

/** 이 사람이 볼 수 있는 범위로 grade·cls를 맞춘다. */
function dashScope_(me, grade, cls) {
  grade = Number(grade) || 0; cls = Number(cls) || 0;
  if (me.role === '담임') {
    if (!me.grade || !me.cls) throw new Error('사용자 탭에서 선생님 줄의 학년과 반을 채워 주세요.');
    return { grade: me.grade, cls: me.cls, fixed: 'class' };
  }
  if (me.role === '부장' && me.grade) return { grade: me.grade, cls: cls, fixed: 'grade' };
  return { grade: grade, cls: grade ? cls : 0, fixed: '' };
}

function inScope_(sc, g, c) {
  return (!sc.grade || Number(g) === sc.grade) && (!sc.cls || Number(c) === sc.cls);
}

/** 이번 학기 시작일: 3월 1일 또는 9월 1일. */
function semesterStart_(today) {
  var y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  if (m >= 9) return y + '-09-01';
  if (m >= 3) return y + '-03-01';
  return (y - 1) + '-09-01';
}

/** 그 날짜가 든 주의 월요일. */
function weekOf_(d) {
  var t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

/** 올해 범위 안 기록과 학생 묶음. 내보내기도 같이 쓴다. */
function dashData_(sc) {
  var cfg = config_();
  var roster = {};
  users_().forEach(function (u) {
    if (u.role !== '학생' || !u.grade || !u.cls || !u.num || !inScope_(sc, u.grade, u.cls)) return;
    roster[u.grade + '-' + u.cls + '-' + u.num] = u;
  });
  var logs = rows_('독서 기록').filter(function (r) {
    return Number(r['학년도']) === cfg.year && r['학년'] && r['반'] && r['번호'] && inScope_(sc, r['학년'], r['반']);
  });
  var students = {};
  var touch = function (g, c, n) {
    var k = g + '-' + c + '-' + n;
    return students[k] || (students[k] = { key: k, grade: g, cls: c, num: n, name: (roster[k] || {}).name || '', email: (roster[k] || {}).email || '', inRoster: !!roster[k], logs: [], modes: {} });
  };
  Object.keys(roster).forEach(function (k) { var u = roster[k]; touch(u.grade, u.cls, u.num); });
  logs.forEach(function (r) {
    var s = touch(Number(r['학년']), Number(r['반']), Number(r['번호']));
    s.logs.push(r);
    s.modes[String(r['접속 방식']) || '간편'] = true;
  });
  return { cfg: cfg, roster: roster, logs: logs, students: students };
}

function staff_dashboard(grade, cls) {
  var me = requireStaff_();
  var sc = dashScope_(me, grade, cls);
  var D = dashData_(sc), cfg = D.cfg;
  var today = today_(), semStart = semesterStart_(today);
  var tax = taxonomy_();
  var visible = D.logs.filter(function (r) { return !yes_(r['숨김']); });
  var done = visible.filter(function (r) { return String(r['상태']) === '다 읽었어요'; });

  // 학생별
  var list = Object.keys(D.students).map(function (k) { return D.students[k]; }).sort(function (a, b) {
    return a.grade - b.grade || a.cls - b.cls || a.num - b.num;
  }).map(function (s) {
    var mine = s.logs.filter(function (r) { return !yes_(r['숨김']); });
    var fin = mine.filter(function (r) { return String(r['상태']) === '다 읽었어요'; });
    var topics = {};
    mine.forEach(function (r) { splitList_(r['관심 주제']).forEach(function (t) { topics[t] = true; }); });
    var last = mine.map(function (r) { return dateStr_(r['저장 시각']); }).sort().pop() || '';
    var semDone = fin.filter(function (r) { return (dateStr_(r['완독일']) || dateStr_(r['저장 시각'])) >= semStart; }).length;
    return {
      key: s.key, grade: s.grade, cls: s.cls, num: s.num, name: s.name, inRoster: s.inRoster,
      mode: Object.keys(s.modes).join('·'), logs: mine.length, done: fin.length, semDone: semDone,
      recommended: fin.filter(function (r) { return yes_(r['후배 추천']); }).length,
      topics: Object.keys(topics).length, last: last
    };
  });
  var active = list.filter(function (s) { return s.logs > 0; });
  var hasRoster = Object.keys(D.roster).length > 0;
  var base = list; // 명단 학생 + 명단에 없어도 기록이 있는 학생

  // 미참여: 명단이 있으면 명단에서 기록 0, 없으면 반마다 1번부터 가장 큰 번호 사이의 빠진 번호
  var missing = [];
  if (hasRoster) {
    missing = list.filter(function (s) { return s.inRoster && !s.logs; }).map(function (s) { return { grade: s.grade, cls: s.cls, num: s.num, name: s.name }; });
  } else {
    var byClass = {};
    active.forEach(function (s) { var k = s.grade + '-' + s.cls; (byClass[k] = byClass[k] || { g: s.grade, c: s.cls, nums: {} }).nums[s.num] = true; });
    Object.keys(byClass).forEach(function (k) {
      var b = byClass[k], top = Math.max.apply(null, Object.keys(b.nums).map(Number));
      for (var n = 1; n < top; n++) if (!b.nums[n]) missing.push({ grade: b.g, cls: b.c, num: n, name: '' });
    });
  }

  // 분포
  var topicCount = {}, typeCount = {};
  visible.forEach(function (r) {
    splitList_(r['관심 주제']).forEach(function (t) { topicCount[t] = (topicCount[t] || 0) + 1; });
    var ty = String(r['책의 종류'] || ''); if (ty) typeCount[ty] = (typeCount[ty] || 0) + 1;
  });
  var colors = {};
  tax.topics.forEach(function (t) { colors[t.name] = t.color; });
  var topicDist = tax.topics.map(function (t) { return { name: t.name, n: topicCount[t.name] || 0, color: t.color }; })
    .sort(function (a, b) { return b.n - a.n; });
  var typeDist = tax.types.map(function (t) { return { name: t.name, n: typeCount[t.name] || 0 }; }).sort(function (a, b) { return b.n - a.n; });

  // 최근 10주
  var weeks = [], thisWeek = weekOf_(today);
  for (var i = 9; i >= 0; i--) {
    var t = new Date(thisWeek + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 7 * i);
    weeks.push({ week: t.toISOString().slice(0, 10), n: 0 });
  }
  var wIdx = {}; weeks.forEach(function (w, j) { wIdx[w.week] = j; });
  visible.forEach(function (r) { var w = wIdx[weekOf_(dateStr_(r['저장 시각']))]; if (w !== undefined) weeks[w].n++; });

  // 반(또는 학년)끼리 비교
  var groupBy = sc.grade ? (sc.cls ? null : 'cls') : 'grade';
  var groups = [];
  if (groupBy) {
    var gm = {};
    list.forEach(function (s) {
      var k = s[groupBy];
      var x = gm[k] || (gm[k] = { key: k, label: groupBy === 'cls' ? s.cls + '반' : s.grade + '학년', roster: 0, known: 0, active: 0, logs: 0, done: 0 });
      x.known++;
      if (s.inRoster) x.roster++;
      if (s.logs) x.active++;
      x.logs += s.logs; x.done += s.done;
    });
    groups = Object.keys(gm).map(function (k) { return gm[k]; }).sort(function (a, b) { return a.key - b.key; });
  }

  // 맞춤 추천 읽음률(로그인 학생만)
  var emails = {};
  list.forEach(function (s) { if (s.inRoster && D.roster[s.key].email) emails[D.roster[s.key].email] = true; });
  var shown = 0, read = 0;
  rows_('맞춤 추천').forEach(function (r) {
    if (!emails[String(r['학생 이메일']).toLowerCase()] || !Number(r['보여준 횟수'])) return;
    shown++; if (String(r['반응']) === '읽음') read++;
  });

  var reports = staffReportsIn_(sc).length;
  var pct = function (a, b) { return b ? Math.round(a / b * 100) : null; };
  var threeUp = base.filter(function (s) { return s.semDone >= 3; }).length;
  var avgTopics = active.length ? Math.round(active.reduce(function (a, s) { return a + s.topics; }, 0) / active.length * 10) / 10 : null;
  return {
    scope: { grade: sc.grade, cls: sc.cls, fixed: sc.fixed, label: scopeLabel_(sc) },
    classesPerGrade: cfg.classesPerGrade, year: cfg.year, today: today, semesterStart: semStart,
    hasRoster: hasRoster,
    figures: {
      logs: visible.length, done: done.length,
      active: active.length, known: list.length,
      threeBooks: { n: threeUp, of: base.length, pct: pct(threeUp, base.length), target: DASH_TARGETS_.threeBooks * 100 },
      recommend: { n: done.filter(function (r) { return yes_(r['후배 추천']); }).length, of: done.length, pct: pct(done.filter(function (r) { return yes_(r['후배 추천']); }).length, done.length), target: DASH_TARGETS_.recommend * 100 },
      topics: { avg: avgTopics, target: DASH_TARGETS_.topics },
      recRead: { n: read, of: shown, pct: pct(read, shown), target: DASH_TARGETS_.recRead * 100 }
    },
    weeks: weeks, topics: topicDist, types: typeDist, groups: groups, groupBy: groupBy,
    missing: missing, students: list, openReports: reports
  };
}

function scopeLabel_(sc) {
  if (!sc.grade) return '전교';
  return sc.grade + '학년' + (sc.cls ? ' ' + sc.cls + '반' : ' 전체');
}

/** 학생 한 명의 올해 기록(대시보드에서 펼쳐 보기). */
function staff_studentLogs(grade, cls, num) {
  var me = requireStaff_();
  var sc = dashScope_(me, grade, cls);
  if (!inScope_(sc, grade, cls)) throw new Error('볼 수 있는 반이 아니에요.');
  var cfg = config_();
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  return rows_('독서 기록').filter(function (r) {
    return Number(r['학년도']) === cfg.year && Number(r['학년']) === Number(grade) && Number(r['반']) === Number(cls) && Number(r['번호']) === Number(num);
  }).sort(function (a, b) { return String(timeStr_(b['저장 시각'])).localeCompare(timeStr_(a['저장 시각'])); }).map(function (r) {
    var b = cat[String(r['책 ID'])] || {};
    return {
      title: String(r['제목'] || b.title || ''), author: b.author || '', status: String(r['상태']), finishedOn: dateStr_(r['완독일']),
      saved: dateStr_(r['저장 시각']), rating: Number(r['별점']) || null,
      comment: yes_(r['숨김']) ? '(숨긴 글)' : String(r['한 줄 감상'] || ''),
      topics: String(r['관심 주제'] || ''), type: String(r['책의 종류'] || ''), recommend: yes_(r['후배 추천']),
      reason: yes_(r['숨김']) ? '' : String(r['추천 이유'] || ''), mode: String(r['접속 방식'] || '')
    };
  });
}

/** 범위 안 학생이 쓴 글에 대한 접수된 신고. */
function staffReportsIn_(sc) {
  var logs = {};
  rows_('독서 기록').forEach(function (r) { logs[String(r['기록 ID'])] = r; });
  return rows_('신고').filter(function (r) {
    if (String(r['처리 상태']) !== '접수') return false;
    var l = logs[String(r['기록 ID'])];
    return !sc || (l && inScope_(sc, l['학년'], l['반']));
  }).map(function (r) { return { r: r, l: logs[String(r['기록 ID'])] || {} }; });
}
