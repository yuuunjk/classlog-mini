/* 미니 학급일지 (classlog-mini) service worker — v1.1.0 r5
   · 오프라인 캐시: classlog-mini-v1.1.0-r5
   · r5 — 🏥 법정감염병 출석인정결석 안내 문구(결석 › 법정전염병 · 사유 프리셋 독감·코로나19·수두·전염성 눈병 · 등록 직후 시트·복사 · 조회·문구 탭 항목) · 결석 세부 구분 5종 정비(질병·경조사·법정전염병·미인정 + 체험학습, 옛 병결·인정 호환)
   · r4 — ✏️ 출결 수정에서 하루 기록을 여러 날(기간)로 변경 가능(수정 때도 ‘여러 날 이어서 기록’ 체크 · 종료일 수정 · 확대·축소·옮기기 · 기간 기록 start~end·days · 기간 첫 수업일 한 건 저장 후 수업일마다 펼침 · 기간 안 옛 단일 기록 정리 · 학급일지와 병합 시 기간 정보 보존)
   · r3 — 📋 오늘 한눈에 3줄 요약 배너(헤더 아래 · 오늘 출결 카드 위): 👥 출결(오늘 체험학습·결석·지각·조퇴 인원/이름) · 📄 서류(미제출 건수·학생·서류명) · 🗓️ 일정(오늘 업무·학사 일정) — 오늘 데이터에서 동적으로 계산 · 출결·서류 줄을 누르면 오늘 출결 내역으로 스크롤 · 라벨 50px 칼정렬 · 테마 토큰만 사용(6색·나이트) · ?v=1.1.0-r5
   · r1(v1.1.0) — 📝 할일 날짜 넘기기(‹ 오늘 › · 오늘로) · 상단 동기화 상태 한 줄(드라이브 동기화됨 · 방금 저장 / 동기화 중… / 미연결) · 출결·상담 학생 초성/번호 빠른 찾기 · 상담 4칸 자주 쓰는 상용구 칩 · 화면 버전을 v1.1.0 으로 올림
   · r6 — 🧮 체험학습 누적 일수: 옛 형식·속성 없는 기록(접두어 없는 sub·기간만 있는 기록) 해석 · 기간·속성·문구 모두 없으면 기간 수업일 수 · 중복 기간 한 번만 · 제외한 날 차감 · 복사 시 span 으로 본인 기록 제외 · 출결 기록 버튼의 ‘하이톡 내용 바로 입력’ 부제 삭제 · 조회·문구에 경조사(결혼) 안내 추가
   · r5 — 🎨 앱 아이콘 교체(2안 · 딥 초록 칠판 + 골드 테두리 · icon 4종 · maskable 안전 영역) · 아이콘 주소에 ?v=1.1.0-r2 캐시 버스팅 · 잠금 화면 상단 로고를 새 아이콘 이미지로
   · r2 — 〰️ 3×3 패턴판 한 손 크기로 축소(잠금 228~240 → 188~192px · 설정 등록판 236 → 192px · 점 40px·안쪽 점 20/27px · SVG viewBox 192 · 터치 판정 반경 24px 유지) · ⚙️ 상담 페이지 안(헤더 한 곳)에 빠른체크 편집 버튼 → 팝업에서 4칸 문구 추가·삭제·기본값 복원(DB.settings.counselChips · 학급일지 r27 과 드라이브 동기화)
   · r4 — ⚙️ 경조사 사유 칩 편집(추가·삭제 · DB.settings.freqReasons abs_event · 학급일지와 공유) · 이름 표기 ‘미니 학급일지’
   · r3 — 지각·조퇴 서류 표기 확인서(진단서→확인서 · 확인서 제출/미제출 기록용 체크) · 잠금 화면 3×3 패턴 점 가운데 정렬/판정 반경 보정
   · student/CSV 민감 정보는 앱 localStorage 에만 있고, 여기 캐시에는 정적 파일만 담아요
   · 캐시 정리는 classlog-mini-* 만 (같은 주소의 다른 앱 캐시는 건드리지 않아요) */
var CACHE = "classlog-mini-v1.1.0-r5";
var ASSETS = [
  "./", "./index.html", "./manifest.json",
  "./css/styles.css?v=1.1.0-r5", "./css/lock.css?v=1.1.0-r5", "./js/app.js?v=1.1.0-r5",
  "./css/styles.css", "./css/lock.css", "./js/app.js",
  "./fonts/busanL.woff2", "./fonts/busanM.woff2", "./fonts/busanB.woff2",
  "./icons/icon-180.png?v=1.1.0-r5", "./icons/icon-192.png?v=1.1.0-r5", "./icons/icon-512.png?v=1.1.0-r5", "./icons/icon-512-maskable.png?v=1.1.0-r5"
];

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(ASSETS); }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return /^classlog-mini/i.test(k) && k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  var url;
  try{ url = new URL(req.url); }catch(err){ return; }
  if(url.origin !== self.location.origin) return;      /* Apps Script 등 외부 요청은 그대로 */
  if(req.mode === "navigate"){
    e.respondWith(
      fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put("./index.html", copy); });
        return res;
      }).catch(function(){ return caches.match("./index.html"); })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(res){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); });
        return res;
      });
    })
  );
});
