/* 화면 시험용 예시 데이터 (지어낸 책 제목). 브라우저에서 fake-gas.js와 .gs 파일 다음에 실행. */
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
  var B = [
    ['땅속 개미 마을의 하루', '곤충', '지식책'], ['할머니의 장독대', '가족의 여러 모습', '그림책'], ['별을 세는 고양이', '별과 행성', '그림책'],
    ['꼬르륵 배 속 여행', '음식이 몸속을 지나가는 길', '만화'], ['우리 동네 시장 탐험', '우리 동네와 고장', '지식책'], ['화가 난 날의 일기', '내 마음', '동화·소설'],
    ['바다 밑 문어 박사', '바다 동물', '도감'], ['종이로 만드는 공룡', '종이접기와 모형 만들기', '활동책'], ['세종 임금의 비밀 노트', '실제 인물의 삶', '동화·소설'],
    ['지구가 뜨거워요', '기후위기', '지식책'], ['말놀이 동시집', '말놀이', '시·동시'], ['로봇 친구 삐뽀', '로봇·코딩·인공지능', '동화·소설'],
    ['석탑을 쌓은 사람들', '문화유산', '활동책'], ['투표하는 동물 마을', '선거와 민주주의', '그림책'], ['소리가 보이는 실험실', '빛과 소리', '활동책'],
    ['전통놀이 한마당', '전통놀이', '활동책'], ['세계의 설날', '세계의 명절', '지식책'], ['뼈다귀 삼형제', '뼈와 근육', '만화'],
    ['친구랑 싸운 날', '친구와 다툼·화해', '그림책'], ['화산이 깨어났다', '화산과 지진', '지식책'], ['씨앗 하나의 여행', '나무와 꽃', '그림책'],
    ['수학 탐정 콩콩', '규칙과 수학 퍼즐', '동화·소설'], ['춤추는 미술관', '화가와 작품', '그림책'], ['축구왕 민재', '축구·야구·배구', '동화·소설']
  ];
  var tax = taxonomy_();
  var ids = B.map(function (b, i) { return api_addBook({ title: b[0], author: ['박지은', '최민호', '정다운', '윤서준', '오하람'][i % 5], publisher: ['푸른숲', '해바라기', '작은곰'][i % 3] }).id; });
  var save = function (who, i, extra) {
    return api_saveLog(Object.assign({ mode: 'simple', who: who, bookId: ids[i], status: '다 읽었어요', finishedOn: 'today', rating: 4 + (i % 2), comment: '',
      words: [B[i][1]], type: B[i][2], acts: [i % 4 === 0 ? '관찰하기' : '읽기만 했어요'], recommend: true, reason: '', scope: '나와 선생님' }, extra || {}));
  };
  for (var c = 1; c <= 4; c++) for (var n = 1; n <= 6; n++) {
    Object.keys(FAKE.cache).forEach(function (k) { if (k.indexOf('rl:') === 0) delete FAKE.cache[k]; });
    for (var k = 0; k < 5; k++) save({ grade: 3, cls: c, num: n }, (c * 2 + n + k * 3) % 24, k === 0 ? { comment: '문어가 색을 바꾸는 장면이 신기했어요', scope: '우리 학교' } : null);
  }
  // 작년 선배 추천 이유
  var lt = table_('독서 기록');
  lt.rows.slice(0, 12).forEach(function (r, i) {
    r['학년도'] = 2026; r['추천 이유'] = ['그림이 멋져요. 마지막 장면에서 깜짝 놀라요', '읽고 나면 개미를 찾고 싶어져요', '배 속이 어떻게 생겼는지 웃으면서 알게 돼요'][i % 3];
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
  var f = staff_buildList(3, 'first');
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16].forEach(function (i) { f = staff_addItem(f.list.id, ids[i]); });
  staff_approve(f.list.id);
  FAKE.email = 'lib@s.kr';
  staff_approve(f.list.id);
  FAKE.email = 'head3@s.kr';
  staff_buildList(3, 'next');
  // 로그인 학생 기록
  FAKE.email = 'kid1@s.kr';
  [1, 6, 3].forEach(function (i) { api_saveLog({ mode: 'login', bookId: ids[i], status: '다 읽었어요', rating: 5, words: [B[i][1]], type: B[i][2], acts: ['관찰하기'], recommend: true, reason: '최고' }); });
  FAKE.email = window.SEED_AS || 'kid1@s.kr';
})();
