/**
 * 처음 설정, 시트 메뉴, 매일 밤 작업, 새 학년도.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('독서 앱')
    .addItem('처음 설정 (탭 만들기)', 'setup')
    .addSeparator()
    .addItem('지금 집계하기 (분류·추천 풀·맞춤 추천)', 'nightly')
    .addItem('매일 밤 자동 집계 켜기', 'installNightlyTrigger')
    .addSeparator()
    .addItem('새 학년도로 넘기기', 'newSchoolYear')
    .addToUi();
}

/**
 * 탭이 없으면 만들고 머리글·처음 값·서식을 넣는다. 이미 있는 탭과 값은 건드리지 않는다.
 * 여러 번 실행해도 안전하다.
 */
var TEXT_COLS_ = { '설정': ['값'], '책': ['ISBN'] };

function setup() {
  var ss = ss_();
  schoolSeed_(seedYear_(ss));
  var order = Object.keys(SCHEMA);
  order.forEach(function (name, idx) {
    var headers = SCHEMA[name];
    var sh = ss.getSheetByName(name);
    var fresh = !sh;
    if (fresh) sh = ss.insertSheet(name, idx);
    if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
    var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    if (!have.join('')) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    } else {
      // 빠진 열만 뒤에 붙인다
      var missing = headers.filter(function (h) { return have.indexOf(h) < 0; });
      if (missing.length) sh.getRange(1, have.length + 1, 1, missing.length).setValues([missing]);
    }
    var editable = EDITABLE_TABS.indexOf(name) >= 0;
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, sh.getLastColumn())
      .setFontWeight('bold')
      .setBackground(editable ? '#ffe9a8' : '#e4e4e4')
      .setNote(null);
    sh.getRange(1, 1).setNote(TAB_NOTES[name] || '');
    sh.setTabColor(editable ? '#f2b705' : '#9a9a9a');
    headers.forEach(function (h, i) { sh.setColumnWidth(i + 1, COL_WIDTHS[h] || 120); });
    // 글자 그대로 둘 열: 설정 값(쉼표 목록), ISBN(앞자리 0)
    TEXT_COLS_[name] && TEXT_COLS_[name].forEach(function (h) {
      sh.getRange(2, headers.indexOf(h) + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    });
    if (fresh && SEED[name] && SEED[name].length) {
      sh.getRange(2, 1, SEED[name].length, SEED[name][0].length).setValues(SEED[name]);
    }
  });
  addValidations_();
  // 기본으로 생기는 빈 '시트1'은 지운다
  ['시트1', 'Sheet1'].forEach(function (n) {
    var s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  clearCache_();
  try { SpreadsheetApp.getUi().alert('설정을 마쳤어요. 노란 탭은 선생님이 채우고, 회색 탭은 앱이 씁니다.'); } catch (e) { /* 편집기에서 실행 */ }
}

/** 학교 필독 목록을 넣을 학년도: 설정 탭이 이미 있으면 그 값, 없으면 처음 값. */
function seedYear_(ss) {
  var sh = ss.getSheetByName('설정');
  var rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : SEED['설정'];
  var y = rows.filter(function (r) { return String(r[0]) === '현재 학년도'; })[0];
  return Number(y && y[1]) || new Date().getFullYear();
}

/** 드롭다운: 역할, 아이 말, 종류, Y 칸. */
function addValidations_() {
  var ss = ss_();
  var list = function (values) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
  };
  var rangeRule = function (sheetName, col) {
    var src = ss.getSheetByName(sheetName);
    return SpreadsheetApp.newDataValidation().requireValueInRange(src.getRange(2, col, 1000, 1), true).setAllowInvalid(true).build();
  };
  var colOf = function (tab, header) { return SCHEMA[tab].indexOf(header) + 1; };
  var setRule = function (tab, header, rule) {
    var sh = ss.getSheetByName(tab);
    sh.getRange(2, colOf(tab, header), Math.max(sh.getMaxRows() - 1, 1), 1).setDataValidation(rule);
  };
  setRule('사용자', '역할', list(['학생', '담임', '부장', '사서', '관리자']));
  setRule('사용자', '보호자 동의', list(['Y', 'N']));
  setRule('사용자', '활성', list(['Y', 'N']));
  setRule('검색어 사전', '종류', list(['교과서 용어', '비슷한 말']));
  setRule('검색어 사전', '아이가 고를 수 있는 말', rangeRule('아이 말', 2));
  setRule('아이 말', '관심 주제', rangeRule('관심 주제', 1));
  setRule('책 분류', '대표 아이 말', rangeRule('아이 말', 2));
  setRule('책 분류', '책의 종류', rangeRule('책의 종류', 1));
  setRule('책 분류', '사서가 고침', list(['Y', '']));
  setRule('독서 기록', '숨김', list(['Y', '']));
}

/** 매일 밤 실행: 책 분류 → 추천 풀 → 맞춤 추천. */
function nightly() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    clearCache_();
    refreshClassification_();
    refreshPool_();
    recomputeAllRecs_();
  } finally {
    lock.releaseLock();
  }
}

function installNightlyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'nightly') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('nightly').timeBased().everyDays(1).atHour(2).create();
  try { SpreadsheetApp.getUi().alert('매일 새벽 2시쯤 자동으로 집계해요.'); } catch (e) { /* 편집기에서 실행 */ }
}

/**
 * 새 학년도: 현재 학년도 +1, 학생 학년 +1(반·번호는 비움), 6학년은 활성 N.
 * 실행 전에 시트 사본을 만들어 두세요.
 */
function newSchoolYear() {
  var ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { ui = null; }
  if (ui) {
    var ok = ui.alert('새 학년도로 넘길까요?', '학생 학년이 1씩 오르고 반·번호가 비워집니다. 6학년은 졸업 처리됩니다. 먼저 시트 사본을 만들어 두세요.', ui.ButtonSet.OK_CANCEL);
    if (ok !== ui.Button.OK) return;
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var st = table_('설정');
    var y = st.rows.filter(function (r) { return String(r['항목']) === '현재 학년도'; })[0];
    if (y) { y['값'] = Number(y['값']) + 1; writeRow_(st, y); }
    var ut = table_('사용자');
    ut.rows.forEach(function (u) {
      if (String(u['역할']) !== '학생' || String(u['활성']) === 'N') return;
      var g = Number(u['학년']);
      if (g >= 6) { u['활성'] = 'N'; u['메모'] = '졸업'; }
      else if (g) { u['학년'] = g + 1; u['반'] = ''; u['번호'] = ''; }
    });
    rewrite_(ut);
    clearCache_();
  } finally {
    lock.releaseLock();
  }
  if (ui) ui.alert('넘겼어요. 사용자 탭에 새 반과 번호를 채워 주세요.');
}
