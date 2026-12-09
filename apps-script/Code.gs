/**
 * 웹앱 입구.
 *   학생 화면:          배포 주소              (학교 계정 로그인 배포)
 *   학생 간편 기록:     배포 주소?mode=simple  (모든 사용자 배포, 교실 QR코드로만 알림)
 *   부장·사서·교사 화면: 배포 주소?page=staff   (학교 계정 로그인 배포)
 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  var cfg = config_();
  var page = p.page === 'staff' ? 'Staff' : 'Student';
  var t = HtmlService.createTemplateFromFile(page);
  t.forceSimple = p.mode === 'simple';
  t.appName = cfg.appName;
  return t.evaluate()
    .setTitle(page === 'Staff' ? cfg.appName + ' 선생님' : cfg.appName)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** HTML 템플릿에서 다른 파일을 끼워 넣을 때 쓴다: <?!= include('Styles') ?> */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ---------- 설정 ---------- */

function config_() {
  return cached_('config', function () {
    var m = {};
    rows_('설정').forEach(function (r) { m[String(r['항목']).trim()] = r['값']; });
    var num = function (k, d) { var v = Number(m[k]); return isNaN(v) || m[k] === '' || m[k] === undefined ? d : v; };
    var classes = String(m['학년별 반 수'] || '4').split(/[^0-9]+/).filter(String).map(Number);
    var perGrade = [];
    for (var g = 1; g <= 6; g++) perGrade.push(classes.length === 1 ? classes[0] : (classes[g - 1] || classes[classes.length - 1] || 4));
    return {
      schoolName: String(m['학교 이름'] || ''),
      appName: String(m['앱 이름'] || '우리 학년 책장'),
      year: num('현재 학년도', new Date().getFullYear()),
      classesPerGrade: perGrade,
      maxNumber: num('최대 번호', 30),
      listSize: num('필독 목록 권수', 20),
      reviewSize: num('검토 후보 권수', 30),
      minStudents: num('후보 최소 추천 학생 수', 3),
      minClasses: num('후보 최소 추천 학급 수', 2),
      topicCap: num('주제 상한 비율', 0.3),
      minTopics: num('최소 주제 수', 4),
      wStudents: num('가중치 추천 학생 수', 0.5),
      wClasses: num('가중치 추천 학급 수', 0.3),
      wRating: num('가중치 평균 별점', 0.2),
      recCount: num('맞춤 추천 권수', 5),
      recMinLogs: num('맞춤 추천 최소 기록 수', 3),
      maxComment: num('한 줄 감상 최대 글자', 100),
      dailyLimit: num('하루 기록 한도', 10),
      minuteLimit: num('1분 저장 한도', 60),
      banned: splitList_(m['금지어']).map(norm_)
    };
  });
}

/** 관심 주제·아이 말·종류·활동·검색어 사전. */
function taxonomy_() {
  return cached_('taxonomy', function () {
    var sort = function (a, b) { return (Number(a['정렬 순서']) || 0) - (Number(b['정렬 순서']) || 0); };
    var words = rows_('아이 말').sort(sort);
    var topics = rows_('관심 주제').sort(sort).map(function (t) {
      var name = String(t['관심 주제']).trim();
      return {
        name: name, color: String(t['색'] || '#888888'), icon: String(t['그림'] || ''),
        words: words.filter(function (w) { return String(w['관심 주제']).trim() === name; })
          .map(function (w) { return String(w['아이가 고를 수 있는 말']).trim(); })
      };
    });
    var wordTopic = {};
    topics.forEach(function (t) { t.words.forEach(function (w) { wordTopic[w] = t.name; }); });
    return {
      topics: topics,
      wordTopic: wordTopic,
      types: rows_('책의 종류').sort(sort).map(function (r) { return { name: String(r['책의 종류']).trim(), icon: String(r['그림'] || '') }; }),
      activities: rows_('활동').sort(sort).map(function (r) { return { name: String(r['활동']).trim(), icon: String(r['그림'] || '') }; }),
      terms: rows_('검색어 사전').map(function (r) { return { term: String(r['검색어']).trim(), word: String(r['아이가 고를 수 있는 말']).trim() }; })
    };
  });
}

/* ---------- 누가 들어왔나 ---------- */

function users_() {
  return cached_('users', function () {
    return rows_('사용자').filter(function (r) { return String(r['활성']).trim().toUpperCase() !== 'N'; }).map(function (r) {
      return {
        email: String(r['이메일']).trim().toLowerCase(), role: String(r['역할']).trim(),
        grade: Number(r['학년']) || null, cls: Number(r['반']) || null, num: Number(r['번호']) || null,
        name: String(r['표시 이름'] || '').trim(), consent: yes_(r['보호자 동의'])
      };
    });
  });
}

function whoAmI_() {
  var email = '';
  try { email = String(Session.getActiveUser().getEmail() || '').toLowerCase(); } catch (e) { email = ''; }
  if (!email) return { email: '', role: null };
  var u = users_().filter(function (x) { return x.email === email; })[0];
  return u || { email: email, role: null };
}

var STAFF_ROLES_ = ['담임', '부장', '사서', '관리자'];

function requireStaff_() {
  var me = whoAmI_();
  if (STAFF_ROLES_.indexOf(me.role) < 0) throw new Error('교사 화면은 사용자 탭에 담임·부장·사서·관리자로 등록된 학교 계정만 열 수 있어요.');
  return me;
}

/** 로그인 학생이면 학생 정보를, 아니면 null. */
function loginStudent_() {
  var me = whoAmI_();
  return me.role === '학생' ? me : null;
}
