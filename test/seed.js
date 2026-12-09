/* 화면 시험용 예시 데이터 (책은 궁동초 필독 목록, 학생·기록은 지어낸 것). 브라우저에서 fake-gas.js와 .gs 파일 다음에 실행. */
(function () {
  setup();
  replaceAll_('사용자', [
    { '이메일': 'lib@s.kr', '역할': '사서', '표시 이름': '김사서', '활성': 'Y' },
    { '이메일': 'head3@s.kr', '역할': '부장', '학년': 3, '표시 이름': '이부장', '활성': 'Y' },
    { '이메일': 'tch3@s.kr', '역할': '담임', '학년': 3, '반': 2, '표시 이름': '박담임', '활성': 'Y' },
    { '이메일': 'kid1@s.kr', '역할': '학생', '학년': 3, '반': 2, '번호': 15, '표시 이름': '한하늘', '보호자 동의': 'Y', '활성': 'Y' }
  ].concat(['김도윤', '이서아', '박하준', '최지우', '정민준', '강서윤', '조은우', '윤하린', '장시우', '임지아'].map(function (nm, i) {
    return { '역할': '학생', '학년': 3, '반': 2, '번호': i + 1, '표시 이름': nm, '활성': 'Y' }; // 이메일 없는 명단
  })));
  clearCache_();
  // 실제 3학년 필독 목록 22권 + 4학년 책 2권(학교 필독 목록 처음 값)
  var nos = SCHOOL_LISTS[3].concat(SCHOOL_LISTS[4].slice(0, 2));
  var B = nos.map(function (no) { var b = SCHOOL_BOOKS[no - 1]; return [b[1], b[6], b[8]]; });
  var ids = nos.map(function (no) { return 'B' + String(no).padStart(5, '0'); });
  var save = function (who, i, extra) {
    return api_saveLog(Object.assign({ mode: 'simple', who: who, bookId: ids[i], status: '다 읽었어요', finishedOn: 'today', rating: 4 + (i % 2), comment: '',
      words: [B[i][1]], type: B[i][2], acts: [i % 4 === 0 ? '관찰하기' : '읽기만 했어요'], recommend: true, reason: '', scope: '나와 선생님' }, extra || {}));
  };
  for (var c = 1; c <= 4; c++) for (var n = 1; n <= 6; n++) {
    Object.keys(FAKE.cache).forEach(function (k) { if (k.indexOf('rl:') === 0) delete FAKE.cache[k]; });
    for (var k = 0; k < 5; k++) save({ grade: 3, cls: c, num: n }, (c * 2 + n + k * 3) % 24, k === 0 ? { comment: '마지막 장면이 오래 기억에 남아요', scope: '우리 학교' } : null);
  }
  // 작년 선배 추천 이유
  var lt = table_('독서 기록');
  lt.rows.slice(0, 12).forEach(function (r, i) {
    r['학년도'] = 2026; r['추천 이유'] = ['읽다가 몇 번이나 웃었어요. 끝까지 단숨에 읽혀요', '주인공 마음이 내 마음 같아서 좋았어요', '다 읽고 나서 친구랑 이야기하고 싶어져요'][i % 3];
    writeRow_(lt, r);
  });
  // 기록 날짜를 최근 10주에 흩뜨림(대시보드 그림용)
  var all = table_('독서 기록'), base = Date.now();
  all.rows.forEach(function (r, i) {
    if (Number(r['학년도']) !== 2027) return;
    var back = Math.floor(Math.pow((i * 37) % 97 / 97, 1.4) * 68);
    var d = Utilities.formatDate(new Date(base - back * 864e5), 'Asia/Seoul', 'yyyy-MM-dd');
    r['저장 시각'] = d + ' 10:2' + (i % 10) + ':00'; r['완독일'] = d;
    writeRow_(all, r);
  });
  nightly();
  FAKE.email = 'head3@s.kr';
  staff_buildList(3, 'next');
  // 로그인 학생 기록
  FAKE.email = 'kid1@s.kr';
  [1, 6, 3].forEach(function (i) { api_saveLog({ mode: 'login', bookId: ids[i], status: '다 읽었어요', rating: 5, words: [B[i][1]], type: B[i][2], acts: ['관찰하기'], recommend: true, reason: '최고' }); });
  FAKE.email = window.SEED_AS || 'kid1@s.kr';
})();
