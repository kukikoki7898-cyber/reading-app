/**
 * 학년 추천 풀과 필독 목록 (PRD "추천 및 필독 목록 산출 로직").
 *  1단계 후보 조건: 서로 다른 학생 3명 이상, 2개 이상 학급, 학생 1명은 책 1권당 1표
 *  2단계 점수: 0.5·추천 학생 수 + 0.3·추천 학급 수 + 0.2·평균 별점 (학년 안에서 0–1로 맞춤)
 *  3단계 균형: 20권, 한 주제 최대 30%, 최소 4개 주제
 *  4단계 승인: 부장과 사서가 모두 승인해야 공개. 승인 뒤 고치면 다시 승인
 */

/** 올해 추천을 학년별로 집계해 추천 풀 탭에 쓴다. 학년별 행 목록을 돌려준다. */
function refreshPool_() {
  var cfg = config_();
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  var groups = {};
  rows_('독서 기록').forEach(function (r) {
    if (Number(r['학년도']) !== cfg.year || yes_(r['숨김']) || !yes_(r['후배 추천']) || String(r['상태']) !== '다 읽었어요') return;
    var g = Number(r['학년']), id = String(r['책 ID']);
    var k = g + '|' + id;
    var s = groups[k] || (groups[k] = { g: g, id: id, students: {}, classes: {}, stars: [] });
    var sk = String(r['학생 키']).toLowerCase();
    if (s.students[sk]) return; // 학생 1명은 1표
    s.students[sk] = true;
    s.classes[g + '-' + r['반']] = true;
    if (Number(r['별점'])) s.stars.push(Number(r['별점']));
  });
  var rows = Object.keys(groups).map(function (k) {
    var s = groups[k], b = cat[s.id] || {};
    var avg = s.stars.length ? s.stars.reduce(function (a, c) { return a + c; }, 0) / s.stars.length : 0;
    return {
      g: s.g, id: s.id, title: b.title || '', topic: b.topic || '', word: b.word || '', type: b.type || '',
      students: Object.keys(s.students).length, classes: Object.keys(s.classes).length,
      avg: Math.round(avg * 100) / 100, gmin: b.gmin, gmax: b.gmax
    };
  });
  // 학년 안에서 0–1로 맞춘 뒤 가중합
  [1, 2, 3, 4, 5, 6].forEach(function (g) {
    var rs = rows.filter(function (r) { return r.g === g; });
    var maxS = Math.max.apply(null, [1].concat(rs.map(function (r) { return r.students; })));
    var maxC = Math.max.apply(null, [1].concat(rs.map(function (r) { return r.classes; })));
    rs.forEach(function (r) {
      r.score = Math.round((cfg.wStudents * r.students / maxS + cfg.wClasses * r.classes / maxC + cfg.wRating * r.avg / 5) * 1000) / 1000;
      r.ok = r.students >= cfg.minStudents && r.classes >= cfg.minClasses;
    });
  });
  rows.sort(function (a, b) { return a.g - b.g || b.score - a.score || a.title.localeCompare(b.title, 'ko'); });
  var stamp = now_();
  replaceAll_('추천 풀', rows.map(function (r) {
    return {
      '학년도': cfg.year, '학년': r.g, '책 ID': r.id, '제목': r.title, '대표 관심 주제': r.topic, '대표 아이 말': r.word,
      '책의 종류': r.type, '추천 학생 수': r.students, '추천 학급 수': r.classes, '평균 별점': r.avg || '',
      '점수': r.score, '후보 조건': r.ok ? 'Y' : '', '추천 학년': r.gmin ? r.gmin + '–' + (r.gmax || r.gmin) + '학년' : '', '갱신 시각': stamp
    };
  }));
  return rows;
}

/**
 * 점수순 후보에서 주제 균형을 맞춰 size권을 고른다. 고른 책 ID 목록을 돌려준다.
 * 한 주제는 cap권까지, 주제가 minTopics개보다 적으면 빠진 주제의 1위 책을 끌어올린다.
 */
function balancedPick_(cands, size, capRatio, minTopics) {
  var cap = Math.max(1, Math.floor(size * capRatio));
  var picked = [], perTopic = {};
  cands.forEach(function (c) {
    if (picked.length >= size) return;
    var t = c.topic || '(미분류)';
    if ((perTopic[t] || 0) >= cap) return;
    picked.push(c); perTopic[t] = (perTopic[t] || 0) + 1;
  });
  var topicsIn = function () { return Object.keys(perTopic).filter(function (t) { return perTopic[t] > 0; }); };
  var guard = 0;
  while (topicsIn().length < minTopics && guard++ < 20) {
    var missing = cands.filter(function (c) { return picked.indexOf(c) < 0 && !perTopic[c.topic || '(미분류)']; })[0];
    if (!missing) break;
    if (picked.length >= size) {
      // 가장 많은 주제에서 점수가 가장 낮은 책을 뺀다
      var big = topicsIn().sort(function (a, b) { return perTopic[b] - perTopic[a]; })[0];
      if (perTopic[big] <= 1) break;
      for (var i = picked.length - 1; i >= 0; i--) {
        if ((picked[i].topic || '(미분류)') === big) { picked.splice(i, 1); perTopic[big]--; break; }
      }
    }
    picked.push(missing);
    var mt = missing.topic || '(미분류)';
    perTopic[mt] = (perTopic[mt] || 0) + 1;
  }
  picked.sort(function (a, b) { return b.score - a.score; });
  return picked.map(function (c) { return c.id; });
}

/* ---------- 교사 화면 ---------- */

function staff_bootstrap() {
  var me = requireStaff_();
  var cfg = config_();
  return {
    me: { name: me.name || me.email, role: me.role, grade: me.grade, cls: me.cls },
    classesPerGrade: cfg.classesPerGrade,
    appName: cfg.appName, school: cfg.schoolName, year: cfg.year,
    canBuild: me.role === '사서' || me.role === '부장' || me.role === '관리자',
    topicColors: taxonomy_().topics.reduce(function (m, t) { m[t.name] = t.color; return m; }, {}),
    lists: rows_('필독 목록').map(listOut_).sort(function (a, b) { return b.publishYear - a.publishYear || a.grade - b.grade || b.version - a.version; }),
    openReports: staffReportsIn_(reportScope_(me)).length
  };
}

function listOut_(l) {
  return {
    id: String(l['목록 ID']), sourceYear: Number(l['추천 집계 학년도']) || null, publishYear: Number(l['공개 학년도']),
    grade: Number(l['학년']), version: Number(l['버전']), status: String(l['상태']),
    headBy: String(l['부장 승인자'] || ''), headAt: timeStr_(l['부장 승인 시각']),
    libBy: String(l['사서 승인자'] || ''), libAt: timeStr_(l['사서 승인 시각'])
  };
}

/**
 * 후보 만들기.
 * kind 'next': 올해 grade학년 추천으로 다음 학년도 grade학년 목록 초안(후보 30권, 20권 포함)
 * kind 'first': 첫해용 빈 목록(이번 학년도 공개). 교사가 책을 직접 추가한다.
 */
function staff_buildList(grade, kind) {
  var me = requireStaff_();
  if (['사서', '부장', '관리자'].indexOf(me.role) < 0) throw new Error('목록은 부장·사서만 만들 수 있어요.');
  grade = Number(grade);
  if (!(grade >= 1 && grade <= 6)) throw new Error('학년을 골라 주세요.');
  var cfg = config_();
  var publishYear = kind === 'first' ? cfg.year : cfg.year + 1;
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var lt = table_('필독 목록');
    var same = lt.rows.filter(function (l) { return Number(l['공개 학년도']) === publishYear && Number(l['학년']) === grade; });
    var draft = same.filter(function (l) { return ['초안', '검토 중'].indexOf(String(l['상태'])) >= 0; })[0];
    var version = same.reduce(function (m, l) { return Math.max(m, Number(l['버전']) || 0); }, 0);
    var listId;
    if (draft) {
      listId = String(draft['목록 ID']);
      draft['상태'] = '초안'; clearApprovals_(draft); draft['만든 시각'] = now_();
      writeRow_(lt, draft);
      var it = table_('필독 목록 도서');
      it.rows = it.rows.filter(function (i) { return String(i['목록 ID']) !== listId; });
      rewrite_(it);
    } else {
      version += 1;
      listId = publishYear + '-' + grade + '-v' + version;
      append_('필독 목록', [{
        '목록 ID': listId, '추천 집계 학년도': kind === 'first' ? '' : cfg.year, '공개 학년도': publishYear,
        '학년': grade, '버전': version, '상태': '초안', '만든 시각': now_()
      }]);
    }
    if (kind !== 'first') {
      var pool = refreshPool_().filter(function (r) { return r.g === grade && r.ok; });
      var cands = pool.slice(0, cfg.reviewSize);
      var chosen = balancedPick_(cands, cfg.listSize, cfg.topicCap, cfg.minTopics);
      append_('필독 목록 도서', cands.map(function (c, i) {
        var outside = (c.gmin && grade < c.gmin) || (c.gmax && grade > c.gmax);
        return {
          '목록 ID': listId, '순위': i + 1, '책 ID': c.id, '제목': c.title, '대표 관심 주제': c.topic, '책의 종류': c.type,
          '점수': c.score, '추천 학생 수': c.students, '추천 학급 수': c.classes, '평균 별점': c.avg || '',
          '출처': '학생 추천', '포함': chosen.indexOf(c.id) >= 0 ? 'Y' : 'N', '추천 학년 범위 밖': outside ? 'Y' : ''
        };
      }));
    }
    return staff_getList(listId);
  } finally {
    lock.releaseLock();
  }
}

function clearApprovals_(l) {
  l['부장 승인자'] = ''; l['부장 승인 시각'] = ''; l['사서 승인자'] = ''; l['사서 승인 시각'] = '';
}

/** 검토 화면: 목록 + 후보 + 주제·종류 분포. */
function staff_getList(listId) {
  requireStaff_();
  var l = rows_('필독 목록').filter(function (x) { return String(x['목록 ID']) === String(listId); })[0];
  if (!l) throw new Error('목록을 찾지 못했어요.');
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  var items = rows_('필독 목록 도서').filter(function (i) { return String(i['목록 ID']) === String(listId); })
    .sort(function (a, b) { return Number(a['순위']) - Number(b['순위']); })
    .map(function (i) {
      var b = cat[String(i['책 ID'])] || {};
      return {
        bookId: String(i['책 ID']), rank: Number(i['순위']), title: String(i['제목'] || b.title || ''), author: b.author || '',
        topic: String(i['대표 관심 주제'] || b.topic || ''), type: String(i['책의 종류'] || b.type || ''),
        score: Number(i['점수']) || null, students: Number(i['추천 학생 수']) || null, classes: Number(i['추천 학급 수']) || null,
        avg: Number(i['평균 별점']) || null, source: String(i['출처']), included: yes_(i['포함']),
        reason: String(i['제외 사유'] || ''), outside: yes_(i['추천 학년 범위 밖']),
        changedBy: String(i['바꾼 사람'] || ''), gmin: b.gmin || null, gmax: b.gmax || null
      };
    });
  var cfg = config_();
  return { list: listOut_(l), items: items, listSize: cfg.listSize, topicCap: Math.floor(cfg.listSize * cfg.topicCap), minTopics: cfg.minTopics };
}

/** 후보를 포함하거나 빼기. 승인된 목록을 고치면 승인이 풀린다. */
function staff_setItem(listId, bookId, include, reason) {
  var me = requireStaff_();
  return editList_(listId, me, function (it) {
    var r = it.rows.filter(function (i) { return String(i['목록 ID']) === String(listId) && String(i['책 ID']) === String(bookId); })[0];
    if (!r) throw new Error('후보에 없는 책이에요.');
    if (!include && !reason) throw new Error('뺄 때는 사유를 골라 주세요.');
    r['포함'] = include ? 'Y' : 'N';
    r['제외 사유'] = include ? '' : String(reason).slice(0, 60);
    r['바꾼 사람'] = me.name || me.email; r['바꾼 시각'] = now_();
    writeRow_(it, r);
  });
}

/** 교사가 책을 직접 추가("교사 추천"). */
function staff_addItem(listId, bookId) {
  var me = requireStaff_();
  return editList_(listId, me, function (it, list) {
    var exists = it.rows.filter(function (i) { return String(i['목록 ID']) === String(listId) && String(i['책 ID']) === String(bookId); })[0];
    if (exists) {
      exists['포함'] = 'Y'; exists['제외 사유'] = ''; exists['바꾼 사람'] = me.name || me.email; exists['바꾼 시각'] = now_();
      writeRow_(it, exists);
      return;
    }
    var b = catalog_().filter(function (x) { return x.id === String(bookId); })[0];
    if (!b) throw new Error('책을 찾지 못했어요.');
    var maxRank = it.rows.filter(function (i) { return String(i['목록 ID']) === String(listId); })
      .reduce(function (m, i) { return Math.max(m, Number(i['순위']) || 0); }, 0);
    var g = Number(list['학년']);
    append_('필독 목록 도서', [{
      '목록 ID': listId, '순위': maxRank + 1, '책 ID': b.id, '제목': b.title, '대표 관심 주제': b.topic, '책의 종류': b.type,
      '출처': '교사 추가', '포함': 'Y', '추천 학년 범위 밖': (b.gmin && g < b.gmin) || (b.gmax && g > b.gmax) ? 'Y' : '',
      '바꾼 사람': me.name || me.email, '바꾼 시각': now_()
    }]);
  });
}

function editList_(listId, me, fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lt = table_('필독 목록');
    var list = lt.rows.filter(function (l) { return String(l['목록 ID']) === String(listId); })[0];
    if (!list) throw new Error('목록을 찾지 못했어요.');
    if (['공개', '지난 버전'].indexOf(String(list['상태'])) >= 0) {
      throw new Error('공개된 목록은 고칠 수 없어요. [후보 다시 만들기]나 [새 버전]으로 고쳐 주세요.');
    }
    if (me.role === '담임') throw new Error('목록은 부장·사서만 고칠 수 있어요.');
    fn(table_('필독 목록 도서'), list);
    list['상태'] = '검토 중';
    clearApprovals_(list);
    writeRow_(lt, list);
  } finally {
    lock.releaseLock();
  }
  return staff_getList(listId);
}

/** 승인. 부장(그 학년 또는 학년 비움)과 사서가 모두 승인하면 공개된다. */
function staff_approve(listId) {
  var me = requireStaff_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var lt = table_('필독 목록');
    var list = lt.rows.filter(function (l) { return String(l['목록 ID']) === String(listId); })[0];
    if (!list) throw new Error('목록을 찾지 못했어요.');
    if (String(list['상태']) === '공개') throw new Error('이미 공개된 목록이에요.');
    var count = rows_('필독 목록 도서').filter(function (i) { return String(i['목록 ID']) === String(listId) && yes_(i['포함']); }).length;
    if (!count) throw new Error('포함된 책이 없어요.');
    var who = me.name || me.email, at = now_();
    var isHead = me.role === '부장' && (!me.grade || me.grade === Number(list['학년']));
    if (isHead || (me.role === '관리자' && !list['부장 승인자'])) { list['부장 승인자'] = who; list['부장 승인 시각'] = at; }
    else if (me.role === '사서' || me.role === '관리자') { list['사서 승인자'] = who; list['사서 승인 시각'] = at; }
    else throw new Error('승인은 ' + list['학년'] + '학년 부장과 사서교사만 할 수 있어요.');
    if (list['부장 승인자'] && list['사서 승인자']) {
      list['상태'] = '공개';
      lt.rows.forEach(function (o) {
        if (o !== list && String(o['상태']) === '공개' && Number(o['공개 학년도']) === Number(list['공개 학년도']) && Number(o['학년']) === Number(list['학년'])) {
          o['상태'] = '지난 버전'; writeRow_(lt, o);
        }
      });
    } else {
      list['상태'] = '검토 중';
    }
    writeRow_(lt, list);
    // 올해 학생들이 볼 목록이 공개되면 맞춤 추천도 바로 다시 고른다(필독 목록 +2점)
    if (String(list['상태']) === '공개' && Number(list['공개 학년도']) === config_().year) recomputeAllRecs_();
  } finally {
    lock.releaseLock();
  }
  return staff_getList(listId);
}

/** 공개된 목록을 고치고 싶을 때: 같은 책으로 새 버전 초안을 만든다. */
function staff_newVersion(listId) {
  var me = requireStaff_();
  if (['사서', '부장', '관리자'].indexOf(me.role) < 0) throw new Error('부장·사서만 새 버전을 만들 수 있어요.');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var newId;
  try {
    var lt = table_('필독 목록');
    var list = lt.rows.filter(function (l) { return String(l['목록 ID']) === String(listId); })[0];
    if (!list) throw new Error('목록을 찾지 못했어요.');
    var same = lt.rows.filter(function (l) { return Number(l['공개 학년도']) === Number(list['공개 학년도']) && Number(l['학년']) === Number(list['학년']); });
    var draft = same.filter(function (l) { return ['초안', '검토 중'].indexOf(String(l['상태'])) >= 0; })[0];
    if (draft) return staff_getList(String(draft['목록 ID']));
    var v = same.reduce(function (m, l) { return Math.max(m, Number(l['버전']) || 0); }, 0) + 1;
    newId = list['공개 학년도'] + '-' + list['학년'] + '-v' + v;
    append_('필독 목록', [{
      '목록 ID': newId, '추천 집계 학년도': list['추천 집계 학년도'], '공개 학년도': list['공개 학년도'], '학년': list['학년'],
      '버전': v, '상태': '초안', '만든 시각': now_()
    }]);
    var items = rows_('필독 목록 도서').filter(function (i) { return String(i['목록 ID']) === String(listId); }).map(function (i) {
      var o = {}; Object.keys(i).forEach(function (k) { if (k !== '_row') o[k] = i[k]; }); o['목록 ID'] = newId; return o;
    });
    append_('필독 목록 도서', items);
  } finally {
    lock.releaseLock();
  }
  return staff_getList(newId);
}

/** 검토 화면에서 책 찾기(추가용). */
function staff_search(q) {
  requireStaff_();
  return api_search({ q: q });
}

/* ---------- 신고 처리 ---------- */

function staff_reports() {
  var me = requireStaff_();
  return staffReportsIn_(reportScope_(me)).map(function (x) {
    var r = x.r, l = x.l;
    return {
      id: String(r['신고 ID']), at: timeStr_(r['시각']), reason: String(r['사유']), logId: String(r['기록 ID']),
      title: String(l['제목'] || ''), who: l['학년'] ? l['학년'] + '학년 ' + l['반'] + '반' : '',
      comment: String(l['한 줄 감상'] || ''), recReason: String(l['추천 이유'] || '')
    };
  });
}

/** 신고는 담임은 자기 반, 학년이 있는 부장은 자기 학년, 사서·관리자는 전부. */
function reportScope_(me) {
  if (me.role === '담임' && me.grade && me.cls) return { grade: me.grade, cls: me.cls };
  if (me.role === '부장' && me.grade) return { grade: me.grade, cls: 0 };
  return null;
}

/** hide=true면 그 기록을 숨긴다. 어느 쪽이든 신고는 처리 완료. */
function staff_resolveReport(reportId, hide) {
  var me = requireStaff_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rt = table_('신고');
    var r = rt.rows.filter(function (x) { return String(x['신고 ID']) === String(reportId); })[0];
    if (!r) throw new Error('신고를 찾지 못했어요.');
    if (!staffReportsIn_(reportScope_(me)).some(function (x) { return String(x.r['신고 ID']) === String(reportId); })) throw new Error('이미 처리했거나 맡은 반의 신고가 아니에요.');
    r['처리 상태'] = hide ? '숨김' : '문제 없음'; r['처리자'] = me.name || me.email;
    writeRow_(rt, r);
    if (hide) {
      var lt = table_('독서 기록');
      var l = lt.rows.filter(function (x) { return String(x['기록 ID']) === String(r['기록 ID']); })[0];
      if (l) { l['숨김'] = 'Y'; writeRow_(lt, l); }
    }
  } finally {
    lock.releaseLock();
  }
  return staff_reports();
}
