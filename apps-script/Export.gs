/**
 * 내보내기 (PRD F15).
 *   필독 목록 → PDF(인쇄해서 나눠 주는 한 장) · 엑셀
 *   학생별 독서 기록 → 엑셀(생활기록부 독서활동 기재 참고용)
 * 파일은 배포한 사람 드라이브의 '우리 학년 책장 내보내기' 폴더에 생기고, 요청한 선생님에게만 보기 권한을 준다.
 */

var EXPORT_FOLDER_NAME_ = '우리 학년 책장 내보내기';

function exportFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('EXPORT_FOLDER_ID');
  if (id) {
    try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* 지워졌으면 새로 */ }
  }
  var folder = DriveApp.createFolder(EXPORT_FOLDER_NAME_);
  props.setProperty('EXPORT_FOLDER_ID', folder.getId());
  return folder;
}

/** 폴더에 파일을 만들고 요청한 선생님만 볼 수 있게 한다. */
function deliver_(blob, me) {
  var file = exportFolder_().createFile(blob);
  if (me.email) { try { file.addViewer(me.email); } catch (e) { /* 배포자 본인이면 이미 주인 */ } }
  return { name: file.getName(), url: file.getUrl(), download: 'https://drive.google.com/uc?export=download&id=' + file.getId() };
}

/**
 * 표 여러 개를 엑셀 파일 하나로. 임시 구글 시트를 만들어 xlsx로 받은 뒤 휴지통으로 보낸다.
 * tabs: [{ name, headers, rows: [[...]], widths: [px], nums: [숫자로 둘 열 번호(0부터)], wrap: [줄바꿈할 열 번호] }]
 */
function sheetsToXlsx_(name, tabs) {
  var ss = SpreadsheetApp.create(name);
  try {
    tabs.forEach(function (t, i) {
      var sh = i === 0 ? ss.getSheets()[0] : ss.insertSheet();
      sh.setName(t.name);
      var data = [t.headers].concat(t.rows).map(function (r) { return r.map(function (v) { return v === null || v === undefined ? '' : safeCell_(v); }); });
      var nums = t.nums || [];
      t.headers.forEach(function (h, j) { if (nums.indexOf(j) < 0) sh.getRange(1, j + 1, data.length, 1).setNumberFormat('@'); });
      sh.getRange(1, 1, data.length, t.headers.length).setValues(data).setVerticalAlignment('top');
      sh.getRange(1, 1, 1, t.headers.length).setFontWeight('bold').setBackground('#efe6d2');
      sh.setFrozenRows(1);
      (t.widths || []).forEach(function (w, j) { if (w) sh.setColumnWidth(j + 1, w); });
      (t.wrap || []).forEach(function (j) { sh.getRange(1, j + 1, data.length, 1).setWrap(true); });
    });
    SpreadsheetApp.flush();
    var res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) throw new Error('엑셀 파일로 바꾸지 못했어요(' + res.getResponseCode() + '). 잠시 뒤 다시 해 주세요.');
    return res.getBlob().setName(name + '.xlsx');
  } finally {
    try { DriveApp.getFileById(ss.getId()).setTrashed(true); } catch (e) { /* 무시 */ }
  }
}

/* ---------- 필독 목록 ---------- */

/** 목록 한 개를 내보낼 때 필요한 것을 모은다. */
function listExportData_(listId) {
  var l = rows_('필독 목록').filter(function (x) { return String(x['목록 ID']) === String(listId); })[0];
  if (!l) throw new Error('목록을 찾지 못했어요.');
  var list = listOut_(l);
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  var items = rows_('필독 목록 도서').filter(function (i) { return String(i['목록 ID']) === list.id; })
    .sort(function (a, b) { return Number(a['순위']) - Number(b['순위']); })
    .map(function (i) {
      var b = cat[String(i['책 ID'])] || {};
      return {
        bookId: String(i['책 ID']), rank: Number(i['순위']), title: String(i['제목'] || b.title || ''), author: b.author || '',
        publisher: b.publisher || '', isbn: b.isbn || '', topic: String(i['대표 관심 주제'] || b.topic || ''), type: String(i['책의 종류'] || b.type || ''),
        students: Number(i['추천 학생 수']) || '', classes: Number(i['추천 학급 수']) || '', avg: Number(i['평균 별점']) || '', score: Number(i['점수']) || '',
        source: String(i['출처'] || ''), included: yes_(i['포함']), reason: String(i['제외 사유'] || ''), changedBy: String(i['바꾼 사람'] || '')
      };
    });
  // 책마다 선배 한마디 하나(같은 학년, 추천한 해, 숨기지 않은 글 중 60자 안에서 가장 긴 것)
  var voices = {};
  if (list.sourceYear) {
    rows_('독서 기록').forEach(function (r) {
      if (Number(r['학년도']) !== list.sourceYear || Number(r['학년']) !== list.grade || yes_(r['숨김']) || !yes_(r['후배 추천'])) return;
      var t = String(r['추천 이유'] || '').trim(), id = String(r['책 ID']);
      if (t.length < 4 || t.length > 60) return;
      if (!voices[id] || t.length > voices[id].length) voices[id] = t;
    });
  }
  items.forEach(function (i) { i.voice = voices[i.bookId] || ''; });
  return { list: list, items: items, included: items.filter(function (i) { return i.included; }) };
}

/** fmt: 'pdf' | 'xlsx' */
function staff_exportList(listId, fmt) {
  var me = requireStaff_();
  var cfg = config_();
  var X = listExportData_(listId), l = X.list;
  if (!X.included.length) throw new Error('포함한 책이 없어요.');
  var base = l.publishYear + '학년도 ' + l.grade + '학년 필독 목록' + (l.status === '공개' ? '' : ' (' + l.status + ' v' + l.version + ')');
  var blob;
  if (fmt === 'pdf') {
    blob = listPdf_(base, X, cfg);
  } else {
    blob = sheetsToXlsx_(base, [
      { name: '필독 목록', headers: ['순서', '제목', '지은이', '출판사', 'ISBN', '관심 주제', '책의 종류', '선배 한마디', '추천 학생 수', '추천 학급 수', '평균 별점', '점수', '출처'],
        rows: X.included.map(function (i, k) { return [k + 1, i.title, i.author, i.publisher, i.isbn, i.topic, i.type, i.voice, i.students, i.classes, i.avg, i.score, i.source]; }),
        nums: [0, 8, 9, 10, 11], widths: [44, 220, 110, 100, 120, 110, 90, 260, 80, 80, 70, 60, 80], wrap: [7] },
      { name: '뺀 후보', headers: ['순위', '제목', '지은이', '관심 주제', '책의 종류', '추천 학생 수', '제외 사유', '바꾼 사람'],
        rows: X.items.filter(function (i) { return !i.included; }).map(function (i) { return [i.rank, i.title, i.author, i.topic, i.type, i.students, i.reason, i.changedBy]; }),
        nums: [0, 5], widths: [44, 220, 110, 110, 90, 80, 120, 160] }
    ]);
  }
  return deliver_(blob, me);
}

/** 인쇄용 한 장: 구글 문서로 만들고 PDF로 받는다(한글 글꼴이 그대로 나온다). */
function listPdf_(name, X, cfg) {
  var l = X.list;
  var doc = DocumentApp.create(name);
  try {
    var body = doc.getBody();
    body.setPageWidth(595.28).setPageHeight(841.89).setMarginTop(40).setMarginBottom(40).setMarginLeft(48).setMarginRight(48);
    try { body.editAsText().setFontFamily('Noto Sans KR'); } catch (e) { /* 기본 글꼴 */ }
    var first = body.getParagraphs()[0];
    first.setText(cfg.schoolName + ' · ' + l.publishYear + '학년도' + (l.status === '공개' ? '' : '   [' + l.status + ' — 아직 공개 전]'));
    first.editAsText().setFontSize(10).setForegroundColor('#6b5e4b');
    var title = body.appendParagraph(l.grade + '학년 필독 도서 ' + X.included.length + '권');
    title.setHeading(DocumentApp.ParagraphHeading.TITLE);
    title.editAsText().setFontSize(24).setBold(true).setForegroundColor('#2b2118');
    var sub = body.appendParagraph(l.sourceYear
      ? l.sourceYear + '학년도 ' + l.grade + '학년 선배들이 후배에게 추천한 책이에요. 다 읽으면 ‘읽은 날’ 칸에 날짜를 적어 보세요.'
      : '선생님과 사서 선생님이 고른 책이에요. 다 읽으면 ‘읽은 날’ 칸에 날짜를 적어 보세요.');
    sub.editAsText().setFontSize(10.5).setForegroundColor('#4a3f33');
    sub.setSpacingAfter(10);

    var cells = [['', '책', '지은이', '출판사', '관심 주제', '읽은 날']].concat(X.included.map(function (i, k) {
      return [String(k + 1), i.title, i.author, i.publisher, i.topic, ''];
    }));
    var table = body.appendTable(cells);
    table.setBorderColor('#cdbf9f').setBorderWidth(0.5);
    [26, 205, 72, 68, 78, 50].forEach(function (w, j) { table.setColumnWidth(j, w); });
    table.editAsText().setFontSize(9.5).setForegroundColor('#2b2118');
    var head = table.getRow(0);
    for (var j = 0; j < 6; j++) { head.getCell(j).setBackgroundColor('#efe6d2'); head.getCell(j).editAsText().setBold(true).setFontSize(9); }
    X.included.forEach(function (i, k) {
      var row = table.getRow(k + 1);
      row.getCell(1).editAsText().setBold(true);
      if (i.voice) {
        var p = row.getCell(1).appendParagraph('“' + i.voice + '”');
        p.editAsText().setBold(false).setItalic(true).setFontSize(8.5).setForegroundColor('#6b5e4b');
      }
      for (var c = 0; c < 6; c++) row.getCell(c).setPaddingTop(4).setPaddingBottom(4);
    });

    var by = [];
    if (l.headBy) by.push('학년 부장 ' + l.headBy);
    if (l.libBy) by.push('사서교사 ' + l.libBy);
    var foot = body.appendParagraph(by.length ? by.join(' · ') + ' 승인' + (l.headAt || l.libAt ? ' (' + [l.headAt, l.libAt].sort().pop().slice(0, 10) + ')' : '') : '아직 승인 전인 초안이에요.');
    foot.editAsText().setFontSize(8.5).setForegroundColor('#6b5e4b');
    foot.setSpacingBefore(10);
    doc.saveAndClose();
    return DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName(name + '.pdf');
  } finally {
    try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) { /* 무시 */ }
  }
}

/* ---------- 학생별 독서 기록 ---------- */

/** 대시보드에서 보던 범위(담임은 자기 반)를 엑셀로. */
function staff_exportLogs(grade, cls) {
  var me = requireStaff_();
  var sc = dashScope_(me, grade, cls);
  if (!sc.grade) throw new Error('학년을 골라 주세요.');
  var D = dashData_(sc);
  var cat = {};
  catalog_().forEach(function (b) { cat[b.id] = b; });
  var studs = Object.keys(D.students).map(function (k) { return D.students[k]; })
    .sort(function (a, b) { return a.grade - b.grade || a.cls - b.cls || a.num - b.num; });
  var byDate = function (a, b) { return String(dateStr_(a['완독일']) || dateStr_(a['저장 시각'])).localeCompare(dateStr_(b['완독일']) || dateStr_(b['저장 시각'])); };

  var summary = studs.map(function (s) {
    var fin = s.logs.filter(function (r) { return String(r['상태']) === '다 읽었어요'; }).sort(byDate);
    var line = fin.map(function (r) {
      var b = cat[String(r['책 ID'])] || {};
      return String(r['제목'] || b.title || '') + (b.author ? '(' + b.author + ')' : '');
    }).join(', ');
    return [s.grade, s.cls, s.num, s.name, fin.length, line, line.length, s.modes['간편'] ? '간편 기록 포함 · 학생에게 확인' : ''];
  });
  var detail = [];
  studs.forEach(function (s) {
    s.logs.slice().sort(byDate).forEach(function (r) {
      var b = cat[String(r['책 ID'])] || {};
      var hid = yes_(r['숨김']);
      detail.push([s.grade, s.cls, s.num, s.name, String(r['제목'] || b.title || ''), b.author || '', b.publisher || '', String(r['상태']),
        dateStr_(r['완독일']), Number(r['별점']) || '', hid ? '(숨긴 글)' : String(r['한 줄 감상'] || ''), String(r['관심 주제'] || ''),
        String(r['책의 종류'] || ''), String(r['활동'] || ''), yes_(r['후배 추천']) ? 'Y' : '', hid ? '' : String(r['추천 이유'] || ''),
        String(r['접속 방식'] || ''), timeStr_(r['저장 시각'])]);
    });
  });
  var name = D.cfg.year + '학년도 ' + scopeLabel_(sc) + ' 독서 기록 (' + today_() + ')';
  var blob = sheetsToXlsx_(name, [
    { name: '생기부 참고', headers: ['학년', '반', '번호', '이름', '다 읽은 책 수', '다 읽은 책 (읽은 차례)', '글자 수', '확인할 점'],
      rows: summary, nums: [0, 1, 2, 4, 6], widths: [44, 36, 44, 80, 90, 520, 60, 190], wrap: [5] },
    { name: '독서 기록', headers: ['학년', '반', '번호', '이름', '제목', '지은이', '출판사', '상태', '완독일', '별점', '한 줄 감상', '관심 주제', '책의 종류', '활동', '후배 추천', '추천 이유', '접속 방식', '저장 시각'],
      rows: detail, nums: [0, 1, 2, 9], widths: [44, 36, 44, 80, 200, 100, 90, 80, 90, 44, 240, 150, 80, 140, 70, 200, 70, 130], wrap: [10, 15] }
  ]);
  return deliver_(blob, me);
}
