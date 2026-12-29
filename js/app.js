/* ============================================================
   미니 학급일지 (classlog-mini) v1.1.0 — 앱 스크립트
   · 학급일지(classlog)와 같은 데이터 구조(classlog.v2) · 같은 Apps Script 동기화 규약
     (action:"login" / "save" / "backupList" / "backupGet" · {action, authToken, data})
   · 화면 톤: 학급일지 THEMES 6색 파스텔 + 나이트(data-theme) 를 그대로 따라갑니다
   · 민감 정보(주소·연락처·하교·알레르기)는 이 폰의 localStorage(CSV)에만 — 동기화에 넣지 않음
   ============================================================ */
(function(){
  "use strict";

  var APP_VERSION = "v1.1.0";
  var STORE_KEY = "classlog-mini.db.v1";
  var LOCAL_STU_KEY = "classlog-mini.localStudents.v1";
  var AUTH_KEY = "classlog-mini.syncSession.v1";
  var UI_KEY = "classlog-mini.ui.v1";
  /* ▼ 구글 Apps Script 웹앱 주소 — 비워 두면 ⚙️ 설정 › ☁️ 동기화 에서 넣은 값을 이 기기에 저장해요 */
  var APPS_SCRIPT_URL = "";
  var EMERGENCY_PW = "1004";                   /* 비상 번호 — 내부 허용만, 화면에 절대 보여 주지 않아요 */
  var CACHE_RE = /^classlog-mini/i;

  var DOW = ["일", "월", "화", "수", "목", "금", "토"];
  var KR_HOLIDAYS = {
    "2025-01-01":1,"2025-01-28":1,"2025-01-29":1,"2025-01-30":1,"2025-03-01":1,"2025-03-03":1,
    "2025-05-05":1,"2025-05-06":1,"2025-06-06":1,"2025-08-15":1,"2025-10-03":1,"2025-10-05":1,
    "2025-10-06":1,"2025-10-07":1,"2025-10-08":1,"2025-10-09":1,"2025-12-25":1,
    "2026-01-01":1,"2026-02-16":1,"2026-02-17":1,"2026-02-18":1,"2026-03-01":1,"2026-03-02":1,
    "2026-05-05":1,"2026-05-24":1,"2026-05-25":1,"2026-06-03":1,"2026-06-06":1,"2026-08-15":1,
    "2026-08-17":1,"2026-09-24":1,"2026-09-25":1,"2026-09-26":1,"2026-10-03":1,"2026-10-05":1,
    "2026-10-09":1,"2026-12-25":1,
    "2027-01-01":1,"2027-02-06":1,"2027-02-07":1,"2027-02-08":1,"2027-02-09":1,"2027-03-01":1,
    "2027-05-05":1,"2027-05-13":1,"2027-06-06":1,"2027-08-15":1,"2027-08-16":1,"2027-09-14":1,
    "2027-09-15":1,"2027-09-16":1,"2027-10-03":1,"2027-10-04":1,"2027-10-09":1,"2027-10-11":1,"2027-12-25":1
  };
  var KR_HOLIDAY_FIXED = {
    "01-01":"신정","03-01":"삼일절","05-01":"노동절","05-05":"어린이날",
    "06-06":"현충일","07-17":"제헌절","08-15":"광복절","10-03":"개천절",
    "10-09":"한글날","12-25":"성탄절"
  };
  var KR_HOLIDAY_DATE = {
    "2026-02-16":"설날 연휴","2026-02-17":"설날","2026-02-18":"설날 연휴",
    "2026-03-02":"대체공휴일(삼일절)","2026-05-24":"부처님오신날","2026-05-25":"대체공휴일(부처님오신날)",
    "2026-06-03":"전국동시지방선거일","2026-08-17":"대체공휴일(광복절)",
    "2026-09-24":"추석 연휴","2026-09-25":"추석","2026-10-05":"대체공휴일(개천절)",
    "2027-01-01":"신정"
  };
  var KR_HOLIDAY_TEMP = { "2025-01-27":"임시공휴일","2025-06-03":"임시공휴일(대통령선거)" };

  var STATUS = { att:{label:"출석",short:"출"}, late:{label:"지각",short:"지"}, early:{label:"조퇴",short:"조"}, abs:{label:"결석",short:"결"}, field:{label:"체험학습",short:"체"} };
  var SORDER = ["att","late","early","abs","field"];
  /* v1.1.0 r5 — 결석 세부 구분 4종: 질병 · 경조사 · 법정전염병 · 미인정 (체험학습 포함 5종 체계)
     옛 기록의 ‘병결’→질병 · ‘인정’→법정전염병 으로 안전하게 읽고 표시해요 */
  var SUBS = { att:[], abs:["질병","경조사","법정전염병","미인정"], late:["병지각","경조사","미인정"], early:["병조퇴","경조사","미인정"], field:["가족여행","친인척방문","견학","체험"] };
  function normSubName(sub){
    var s = String(sub == null ? "" : sub).trim();
    if(s === "병결") return "질병";
    if(s === "인정") return "법정전염병";
    return s;
  }
  function isLegalInfectSub(sub){
    var s = String(sub == null ? "" : sub).trim();
    return s === "법정전염병" || s === "인정";
  }
  var REASONS = { att:[], abs:["고열","감기","기침","복통","장염","몸살","독감"], late:["늦잠","버스 지연","병원","가정사정"], early:["병원","몸살","치과","가정사정"], field:["가족여행","친인척방문","견학","체험"] };

  /* ---------------- helpers ---------------- */
  function $(s, r){ return (r || document).querySelector(s); }
  function $$(s, r){ return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s){ return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function pad(n){ return n < 10 ? "0" + n : "" + n; }
  function iso(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseISO(k){ var p = String(k).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function mdLabel(k){ var d = parseISO(k); return (d.getMonth() + 1) + "/" + d.getDate(); }
  function koDate(k){ var d = parseISO(k); return (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + DOW[d.getDay()] + ")"; }
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function addDaysISO(k, n){ var d = parseISO(k); d.setDate(d.getDate() + n); return iso(d); }
  function daysAgoISO(n){ var d = parseISO(TODAY_ISO); d.setDate(d.getDate() - n); return iso(d); }
  function timeLabel(d){ return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function singleLine(s){ return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function byNo(no){ for(var i = 0; i < (DB.students || []).length; i++){ if(Number(DB.students[i].no) === Number(no)) return DB.students[i]; } return null; }
  function nameOf(no){ var s = byNo(no); return s && s.name ? s.name : (no + "번"); }
  /* v1.1.0 — 학생 빠른 찾기: 이름 · 초성(ㄱㅈㅎ) · 번호 */
  function hangulChosung(str){
    var s = String(str == null ? "" : str), CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", out = "";
    for(var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      if(c >= 0xAC00 && c <= 0xD7A3) out += CHO.charAt(Math.floor((c - 0xAC00) / 588));
      else out += s.charAt(i);
    }
    return out.toLowerCase();
  }
  function stuMatchesQuery(st, q){
    q = String(q == null ? "" : q).replace(/\s+/g, "").toLowerCase();
    if(!q) return true;
    var name = String((st && st.name) || "").replace(/\s+/g, "").toLowerCase();
    var no = String((st && st.no) != null ? st.no : "");
    if(name.indexOf(q) >= 0) return true;
    if(/^\d+$/.test(q) && no.indexOf(q) >= 0) return true;
    if(/^[ㄱ-ㅎ]+$/.test(q) && hangulChosung(name).indexOf(q) >= 0) return true;
    return false;
  }
  function nameWithNo(no){ var s = byNo(no); return s ? (no + "번 " + s.name) : (no + "번"); }

  var toastTimer = null;
  function toast(msg, ms){
    var el = $("#toast"); if(!el) return;
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.hidden = true; }, ms || 2000);
  }

  var TODAY_ISO = iso(new Date());
  var NOW_D = parseISO(TODAY_ISO);

  /* ============================================================
     테마 — 학급일지 THEMES 6색 파스텔 + 나이트 모드
     ============================================================ */
  var THEMES = [
    {k:"yellow", label:"옐로우", hint:"기본", sw:["#FFFCF3","#FDE68A","#F59E0B"]},
    {k:"pink", label:"핑크", hint:"모던 블러쉬", sw:["#FCF9FA","#EFD3DC","#D47A92"]},
    {k:"lavender", label:"라벤더", hint:"더스티 바이올렛", sw:["#F9F8FC","#E3DDF4","#8E7CC3"]},
    {k:"blue", label:"블루", hint:"맑은 하늘", sw:["#F6FBFF","#D8EDFF","#52A6F2"]},
    {k:"beige", label:"베이지", hint:"라떼 토프", sw:["#FAF7F4","#E9DED3","#A68B76"]},
    {k:"gray", label:"그레이", hint:"모던 실버", sw:["#F7F8FA","#E3E9F0","#6B7687"]}
  ];
  var THEME_BG = { yellow:"#FFFCF3", pink:"#FCF9FA", lavender:"#F9F8FC", blue:"#F6FBFF", beige:"#FAF7F4", gray:"#F7F8FA", night:"#17191E" };
  function themeDef(k){
    for(var i = 0; i < THEMES.length; i++){ if(THEMES[i].k === k) return THEMES[i]; }
    if(k === "mint") return THEMES.filter(function(t){ return t.k === "lavender"; })[0];
    return THEMES[0];
  }
  function applyTheme(k, opts){
    opts = opts || {};
    var def = themeDef(k);
    DB.settings.theme = def.k;
    var night = !!DB.settings.nightMode;
    document.documentElement.setAttribute("data-theme", night ? "night" : def.k);
    try{ document.documentElement.style.colorScheme = night ? "dark" : ""; }catch(e){}
    var mc = document.querySelector('meta[name="theme-color"]');
    if(mc) mc.setAttribute("content", night ? "#17191E" : (THEME_BG[def.k] || "#FFFCF3"));
    renderThemeGrid();
    renderNightToggle();
    if(!opts.noSave) save();
  }
  function toggleNight(){
    DB.settings.nightMode = !DB.settings.nightMode;
    applyTheme(DB.settings.theme || "yellow");
    toast(DB.settings.nightMode ? "🌙 밤 모드로 바꿨어요 · 차분한 어두운 톤" : "☀️ 낮 모드로 돌아왔어요 · " + themeDef(DB.settings.theme).label + " 톤");
  }
  function renderThemeGrid(){
    var host = $("#themeGrid"); if(!host) return;
    var cur = themeDef(DB.settings.theme).k, night = !!DB.settings.nightMode;
    host.innerHTML = THEMES.map(function(t){
      return '<button class="theme-card' + (t.k === cur ? " on" : "") + '" type="button" data-theme-pick="' + t.k + '">' +
        '<span class="tc-nm">' + t.label + '</span>' +
        '<span class="tc-sw">' + t.sw.map(function(c){ return '<i style="background:' + c + '"></i>'; }).join("") + '</span>' +
        '<span class="tc-on">' + (t.k === cur ? (night ? "✓ 낮 톤" : "✓ 사용 중") : t.hint) + '</span>' +
      '</button>';
    }).join("");
  }
  function renderNightToggle(){ var c = $("#nightToggle"); if(c) c.checked = !!DB.settings.nightMode; }

  /* ============================================================
     DB · 예시 데이터 (모두 가상의 더미)
     ============================================================ */
  function defaultSettings(){
    /* 2026-12-28 — 잠금은 비번·패턴 둘 다 (학급일지와 같은 기록 방식 · 잠금 설정은 기기에만 저장) */
    return { pw:"1234", pattern:"", appLock:true, unlockMode:"both", lockMin:5, backupMs:3600000, lastBackup:0,
             theme:"yellow", nightMode:false, acad:{}, freqReasons:{} };
  }
  function blankDay(){
    return { periods:[], notices:[], tasks:[], memo:"", strokes:[], attendance:[], journal:"", pnotes:{}, work:{ memo:"", strokes:[] } };
  }
  function normStudent(s, i){
    s = s || {};
    return { no: Number(s.no) || (i + 1), name: String(s.name || "").trim(), gender: String(s.gender || "").trim() };
  }
  function normCredRows(list){
    return (list || []).map(function(r, i){
      if(!r) return null;
      return { id: r.id || ("k" + i), label: String(r.label || r.title || "").trim(), idv: String(r.idv || r.account || "").trim(), pw: String(r.pw || "").trim(), memo: String(r.memo || "").trim() };
    }).filter(function(r){ return r && r.label; });
  }

  var DEMO_LOCAL_STU = [
    { no:2, name:"하늘", gender:"여", dropoff:"방과후교실:코딩", allergy:"⑤ 대두, ⑩ 돼지고기", guardian:"모", phone:"010-0000-1234", memo:"" },
    { no:5, name:"민준", gender:"남", dropoff:"정문", allergy:"", guardian:"부", phone:"010-0000-5678", memo:"" },
    { no:9, name:"서아", gender:"여", dropoff:"돌봄교실", allergy:"② 우유", guardian:"모", phone:"010-0000-9012", memo:"" },
    { no:11, name:"지우", gender:"남", dropoff:"방과후교실:농구", allergy:"", guardian:"모", phone:"010-0000-3456", memo:"" },
    { no:14, name:"도윤", gender:"남", dropoff:"늘봄교실", allergy:"① 계란", guardian:"모", phone:"010-0000-7890", memo:"" }
  ];

  function buildDemo(){
    var demoStu = DEMO_LOCAL_STU.map(function(s){ return { no:s.no, name:s.name, gender:s.gender }; });
    var days = {};
    function e(k){ if(!days[k]) days[k] = blankDay(); return days[k]; }

    /* 오늘: 2 하늘 체험학습(3일) · 5 민준 경조사 · 9 서아 병지각 · 11 지우 병결 · 14 도윤 출석 */
    var t = e(TODAY_ISO);
    var fEnd = addDaysISO(TODAY_ISO, 2);
    var fS = wzFmtShort(TODAY_ISO), fE = wzFmtShort(fEnd);
    var fDays = Math.max(1, weekdaysBetween(TODAY_ISO, fEnd).length);
    t.attendance = [
      { no:2, s:"field", sub:"전일체험 · " + fS + "~" + fE + " (" + fDays + "일간 · 누적 " + fDays + "일) · 제주도 가족여행", reason:"가족여행",
        fieldKind:"전일체험", fieldStart:fS, fieldEnd:fE, fieldDays:fDays, fieldDest:"제주도 가족여행", docs:{ apply:false, report:false } },
      { no:5, s:"abs", sub:"경조사", reason:"조부모상", docs:{ paper:false, proof:"none" } },
      { no:9, s:"late", sub:"병지각", reason:"병원 진료", time:"09:10", docs:{ paper:true } },
      { no:11, s:"abs", sub:"병결", reason:"독감", docs:{ paper:false, proof:"none" } }
    ];
    t.tasks = [
      { t:"출결 마감 전 등원 확인", tm:"~09:00", done:true },
      { t:"하늘 체험학습 승인문구 하이톡 발송", tm:"", done:true },
      { t:"주간학습안내 제출", tm:"오늘 15:00", done:false },
      { t:"12월 안전공제회 서류 안내문 발송", tm:"이번 주", done:false },
      { t:"2학기 동아리 활동비 정산", tm:"수요일", done:false },
      { t:"도윤 학부모 상담 후속 확인", tm:"금요일", done:false }
    ];
    t.work = { memo: [
      "12/29 학년협의회 — 융합 프로젝트 안건 정리",
      "방학 전 생활기록부 일정 공유하기",
      "하늘 체험학습 보고서 제출 안내",
      "지우 진단서 제출 확인 후 출결 마감",
      "1월 안전공제회 서류함 정리"
    ].join("\n"), strokes:[] };

    /* 지난 수업일 예시 기록 */
    var back = schoolDaysBack(12);           /* 오래된 → 오늘 */
    function backDay(n){ return back[Math.max(0, back.length - 1 - n)]; }
    var b1 = backDay(1), b2 = backDay(2), b3 = backDay(3), b4 = backDay(4), b5 = backDay(5), b6 = backDay(6);
    e(b1).attendance = [
      { no:14, s:"late", sub:"병지각", reason:"병원", time:"09:05", docs:{ paper:true } },
      { no:9, s:"early", sub:"병조퇴", reason:"치과", time:"13:20", docs:{ paper:true } }
    ];
    e(b2).attendance = [{ no:11, s:"abs", sub:"병결", reason:"고열", docs:{ paper:false, proof:"none" } }];
    var b3s = wzFmtShort(b3);
    e(b3).attendance = [{ no:5, s:"field", sub:"전일체험 · " + b3s + "~" + b3s + " (1일간 · 누적 1일) · 국립과학관 견학", reason:"견학",
      fieldKind:"전일체험", fieldStart:b3s, fieldEnd:b3s, fieldDays:1, fieldDest:"국립과학관 견학", docs:{ apply:true, report:false } }];
    e(b4).attendance = [{ no:2, s:"abs", sub:"병결", reason:"감기", docs:{ paper:true, proof:"done" } }];
    e(b5).attendance = [{ no:14, s:"late", sub:"병지각", reason:"병원", time:"09:02", docs:{ paper:false } }];
    e(b6).attendance = [{ no:9, s:"abs", sub:"병결", reason:"장염", docs:{ paper:false, proof:"none" } }];

    /* 상담 예시 4건 */
    function crec(id, ago, no, target, method, topic, parts, followup){
      var dISO = daysAgoISO(ago), d = parseISO(dISO);
      var filled = [parts.fact, parts.voice, parts.guide, parts.plan].filter(function(x){ return x && x.trim(); });
      var body = filled.join("\n");
      var rec = { id:id, no:no, target:target, method:method, topic:topic, type:method, date:mdLabel(dISO), dow:DOW[d.getDay()],
                  dateISO:dISO, ymd:dISO, title:body.split(/[.\n]/)[0].slice(0, 34), body:body, parts:parts, followup:!!followup };
      if(parts.plan) rec.next = parts.plan;
      return rec;
    }
    var counsel = [
      crec(Date.now() - 4000, 4, 14, "parent", "전화", "학습",
        { fact:"수업 태도 변화가 보여 가정에서 칭찬을 부탁드렸어요.", voice:"저녁에 공부 습관을 어떻게 잡아 줄지 고민이시래요.", guide:"스스로 숙제를 끝냈을 때 바로 칭찬해 주시기로 했어요.", plan:"다음 주에 가정에서의 변화를 다시 여쭤보기" }, true),
      crec(Date.now() - 3000, 6, 2, "student", "면담", "교우관계",
        { fact:"쉬는 시간에 친구와 다투고 속상해했어요.", voice:"먼저 사과하고 싶지만 어색해 망설였어요.", guide:"서로의 입장을 들어 보게 하고 사과 문장을 연습했어요.", plan:"금요일 쉬는 시간에 다시 확인" }, false),
      crec(Date.now() - 2000, 9, 9, "parent", "메시지", "생활습관",
        { fact:"아침 지각이 잦아 등교 시간을 확인드렸어요.", voice:"아침 준비가 늦어집니다.", guide:"전날 가방 싸기와 알람 시간을 함께 정했어요.", plan:"다음 주 아침 등교 시간 확인" }, false),
      crec(Date.now() - 1000, 10, 5, "student", "면담", "정서·마음",
        { fact:"조부모상으로 결석한 뒤 마음을 살폈어요.", voice:"할머니가 보고 싶다고 조용히 말했어요.", guide:"이야기를 들어 주고 마음이 힘들 때 이야기해도 된다고 알려 주었어요.", plan:"다음 주까지 기분 변화 살피기" }, false)
    ];

    return {
      v:2, mode:"demo", className:"6학년 3반",
      students: demoStu,
      days: days,
      counsel: counsel,
      meetings: [],
      noticeTemplates: [noticeDefaultTemplate()],
      info: {
        school: [{ id:"k-demo1", label:"나이스", idv:"goedu3-6", pw:"demo-0000", memo:"" }],
        rooms: [{ id:"k-demo2", label:"과학실", idv:"출입 비번", pw:"demo-0000", memo:"" }, { id:"k-demo3", label:"컴퓨터실", idv:"출입 비번", pw:"demo-0000", memo:"" }],
        roomTable: [], jeonTable: []
      },
      checks: [], evals: [], evalSubjects: [], records: [], photos:{}, budget:{ cats:[], items:[] }, events: [], savedMemos: [],
      settings: defaultSettings(),
      meta: { appUrl: APPS_SCRIPT_URL, lastSync: "—", syncRev: 0 }
    };
  }

  var DB = null, BOOT_RECORDS = 0;
  function normalizeDB(db){
    if(!db || typeof db !== "object") db = buildDemo();
    if(db.mode !== "mine") db.mode = "demo";
    db.students = Array.isArray(db.students) ? db.students.map(normStudent).filter(function(s){ return s.name; }) : [];
    if(!db.days || typeof db.days !== "object" || Array.isArray(db.days)) db.days = {};
    Object.keys(db.days).forEach(function(k){
      var r = db.days[k]; if(!r || typeof r !== "object"){ db.days[k] = blankDay(); return; }
      if(!Array.isArray(r.periods)) r.periods = [];
      if(!Array.isArray(r.notices)) r.notices = [];
      if(!Array.isArray(r.tasks)) r.tasks = [];
      if(!Array.isArray(r.attendance)) r.attendance = [];
      if(!Array.isArray(r.strokes)) r.strokes = [];
      if(typeof r.memo !== "string") r.memo = "";
      if(typeof r.journal !== "string") r.journal = "";
      if(!r.pnotes || typeof r.pnotes !== "object" || Array.isArray(r.pnotes)) r.pnotes = {};
      if(!r.work || typeof r.work !== "object" || Array.isArray(r.work)) r.work = { memo:"", strokes:[] };
      if(typeof r.work.memo !== "string") r.work.memo = "";
      if(!Array.isArray(r.work.strokes)) r.work.strokes = [];
    });
    if(!Array.isArray(db.counsel)) db.counsel = [];
    if(!Array.isArray(db.meetings)) db.meetings = [];
    if(!db.info || typeof db.info !== "object" || Array.isArray(db.info)) db.info = {};
    ["school","rooms","roomTable","jeonTable"].forEach(function(k){ if(!Array.isArray(db.info[k])) db.info[k] = []; });
    db.info.school = normCredRows(db.info.school);
    db.info.rooms = normCredRows(db.info.rooms);
    if(!Array.isArray(db.noticeTemplates)) db.noticeTemplates = [noticeDefaultTemplate()];
    db.noticeTemplates = db.noticeTemplates.filter(Boolean).map(normNoticeTpl);
    db.settings = Object.assign(defaultSettings(), (db.settings && typeof db.settings === "object") ? db.settings : {});
    if(!/^(yellow|pink|lavender|blue|beige|gray)$/.test(String(db.settings.theme || ""))) db.settings.theme = "yellow";
    /* 2026-12-28 — 비밀번호 | 패턴 둘 다 지원 (학급일지와 같은 unlockMode · pattern · 이 기기에만 저장) */
    if(db.settings.unlockMode !== "pin" && db.settings.unlockMode !== "pattern" && db.settings.unlockMode !== "both") db.settings.unlockMode = "both";
    db.settings.pattern = String(db.settings.pattern == null ? "" : db.settings.pattern).replace(/[^0-8]/g, "").slice(0, 9);
    if(db.settings.pattern.length < 4) db.settings.pattern = "";
    if(!/^\d{4,8}$/.test(String(db.settings.pw || ""))) db.settings.pw = "1234";
    if(typeof db.settings.appLock !== "boolean") db.settings.appLock = true;
    if(!(Number(db.settings.lockMin) > 0)) db.settings.lockMin = 5;
    if(!(Number(db.settings.backupMs) > 0)) db.settings.backupMs = 3600000;
    if(!db.meta || typeof db.meta !== "object") db.meta = {};
    if(db.meta.appUrl == null) db.meta.appUrl = APPS_SCRIPT_URL || "";
    if(!db.meta.lastSync) db.meta.lastSync = "—";
    if(!/^\d+$/.test(String(db.meta.syncRev || 0))) db.meta.syncRev = Number(db.meta.syncRev) || 0;
    db.v = 2;
    return db;
  }
  function loadDB(){
    var raw = null;
    try{ raw = localStorage.getItem(STORE_KEY); }catch(e){}
    var db = null;
    try{ db = raw ? JSON.parse(raw) : null; }catch(e){ db = null; }
    if(!db || db.v !== 2) db = buildDemo();
    return normalizeDB(db);
  }
  /* 2026-12-28 — 실시간 양방향 동기화 상태
     · 저장하면 1초 뒤 조용히 자동 업로드(디바운스) · 열려 있는 동안 12초마다 최신 백업 확인(폴링)
     · 다른 앱 갔다 돌아오거나 화면을 켜면(visibilitychange·focus·online) 바로 한 번 */
  var CLOUD_PUSH_DEBOUNCE = 1000;
  var CLOUD_POLL_MS = 12000;
  var CLOUD_REMOTE_FULL_MS = 60000;      /* 파일 지문이 그대로여도 60초에 한 번은 전체 확인 */
  var cloudBusy = false, cloudDirty = false, lastAutoPullAt = 0;
  var cloudPushTimer = null, cloudPollBusy = false, cloudFreshDone = false;
  var lastCloudOkAt = 0;      /* v1.1.0 — 드라이브 업로드 성공 시각 (상단 상태 한 줄 표시용) */
  var lastRemoteFp = "", lastRemoteCheckedAt = 0;
  var pendingRemote = null, pendingRemoteTimer = null;
  function save(opts){
    var noSync = !!(opts && opts.noSync);
    DB.meta = DB.meta || {};
    if(!noSync && DB.mode === "mine") DB.meta.syncRev = Date.now();
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(DB)); }catch(e){ toast("저장 공간이 부족해 저장하지 못했어요"); }
    if(!noSync && DB.mode === "mine"){ cloudDirty = true; scheduleCloudPush(); }
    renderSyncBadge();
  }

  /* ============================================================
     이 폰에만 저장하는 학생 CSV (하교 · 알레르기 · 보호자 연락처)
     ============================================================ */
  var ALLERGENS = [
    {n:1,short:"계란",keys:["난류","계란","달걀","알류"]},{n:2,short:"우유",keys:["우유","유제품","치즈","버터"]},
    {n:3,short:"메밀",keys:["메밀"]},{n:4,short:"땅콩",keys:["땅콩"]},{n:5,short:"대두",keys:["대두","콩","두부","된장","간장"]},
    {n:6,short:"밀",keys:["밀가루","소맥","밀","빵","국수"]},{n:7,short:"고등어",keys:["고등어"]},{n:8,short:"게",keys:["꽃게","대게","게"]},
    {n:9,short:"새우",keys:["새우"]},{n:10,short:"돼지고기",keys:["돼지고기","돼지","돈육"]},{n:11,short:"복숭아",keys:["복숭아"]},
    {n:12,short:"토마토",keys:["토마토"]},{n:13,short:"아황산",keys:["아황산류","아황산","이산화황"]},{n:14,short:"호두",keys:["호두"]},
    {n:15,short:"닭",keys:["닭고기","닭","계육"]},{n:16,short:"소고기",keys:["쇠고기","소고기","우육"]},{n:17,short:"오징어",keys:["오징어"]},
    {n:18,short:"조개",keys:["조개류","조개","굴","전복","홍합"]},{n:19,short:"잣",keys:["잣"]}
  ];
  var CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳".split("");
  function allergyTags(raw){
    var s = String(raw || "").trim(); if(!s) return [];
    var out = [];
    function add(t){ t = String(t || "").trim(); if(t && out.indexOf(t) < 0) out.push(t); }
    var toks = s.replace(/[()]/g, " ").split(/[,、;/]+/).map(function(x){ return x.trim(); }).filter(Boolean);
    toks.forEach(function(tok){
      var onlyNums = tok.replace(/[①-⑳0-9.\s·]/g, "");
      if(!onlyNums){
        var nums = [];
        Array.from(tok).forEach(function(ch){ var i = CIRCLED.indexOf(ch); if(i >= 0) nums.push(i + 1); });
        tok.replace(/\d+/g, function(d){ nums.push(Number(d)); return d; });
        nums.forEach(function(n){ var a = ALLERGENS.filter(function(x){ return x.n === n; })[0]; if(a) add((CIRCLED[n - 1] || (n + "번")) + " " + a.short); });
        return;
      }
      for(var i = 0; i < ALLERGENS.length; i++){
        var al = ALLERGENS[i];
        for(var j = 0; j < al.keys.length; j++){
          if(tok.replace(/\s/g, "").indexOf(al.keys[j]) >= 0){ add((CIRCLED[al.n - 1] || (al.n + "번")) + " " + al.short); return; }
        }
      }
      add(tok);
    });
    return out;
  }
  function loadLocalStu(){
    try{
      var raw = localStorage.getItem(LOCAL_STU_KEY);
      if(!raw) return null;
      var o = JSON.parse(raw);
      if(o && Array.isArray(o.rows)) return { demo: !!o.demo, rows: o.rows };
    }catch(e){}
    return null;
  }
  function saveLocalStu(rows, demo){
    try{ localStorage.setItem(LOCAL_STU_KEY, JSON.stringify({ demo: !!demo, rows: rows.map(function(r){
      return { no:Number(r.no)||0, name:String(r.name||"").trim(), gender:String(r.gender||"").trim(), dropoff:String(r.dropoff||"").trim(),
               allergy:String(r.allergy||"").trim(), guardian:String(r.guardian||"").trim(), phone:String(r.phone||"").trim(), memo:String(r.memo||"").trim() };
    }) })); }catch(e){ toast("이 폰에 저장하지 못했어요"); }
  }
  function localStuRows(){
    var st = loadLocalStu();
    if(st){ if(st.demo && DB.mode !== "demo") return []; return st.rows || []; }
    return DB.mode === "demo" ? DEMO_LOCAL_STU.slice() : [];
  }
  function parseCSV(txt){
    var text = String(txt || "").replace(/^\uFEFF/, "");
    var rows = [], row = [], cur = "", inQ = false;
    for(var i = 0; i < text.length; i++){
      var ch = text[i];
      if(inQ){
        if(ch === '"' && text[i + 1] === '"'){ cur += '"'; i++; }
        else if(ch === '"'){ inQ = false; }
        else cur += ch;
      } else {
        if(ch === '"') inQ = true;
        else if(ch === "," || ch === "\t"){ row.push(cur.trim()); cur = ""; }
        else if(ch === "\n" || ch === "\r"){
          if(ch === "\r" && text[i + 1] === "\n") i++;
          row.push(cur.trim()); cur = "";
          if(row.some(Boolean)) rows.push(row);
          row = [];
        } else cur += ch;
      }
    }
    row.push(cur.trim());
    if(row.some(Boolean)) rows.push(row);
    return rows;
  }
  var CSV_ALIASES = {
    no:["번호","번","no","반번호","출석번호"], name:["이름","성명","name"], gender:["성별","gender"],
    dropoff:["하교","하교방식","방과후","방과후교실","dropoff"], allergy:["알레르기","건강","건강메모","알러지","allergy","health"],
    guardian:["보호자","보호자구분","guardian"], phone:["연락처","보호자연락처","모연락처","부연락처","전화","phone","tel"], memo:["비고","메모","memo"]
  };
  function importCSVText(txt){
    var rows = parseCSV(txt);
    if(rows.length < 2) return { ok:false, msg:"머리글 줄과 학생 줄이 있어야 해요 (2줄 이상)." };
    var rawHead = rows[0].map(function(h){ return String(h || "").replace(/\s+/g, ""); });
    var head = rawHead.map(function(h){ return h.toLowerCase(); });
    var idx = {};
    Object.keys(CSV_ALIASES).forEach(function(k){
      for(var i = 0; i < head.length; i++){
        if(CSV_ALIASES[k].indexOf(head[i]) >= 0 || CSV_ALIASES[k].indexOf(rawHead[i]) >= 0){ idx[k] = i; break; }
      }
    });
    if(idx.name == null && idx.no == null) return { ok:false, msg:"‘번호’ 또는 ‘이름’ 열을 찾지 못했어요." };
    var out = [], seen = {}, skipped = 0;
    for(var r = 1; r < rows.length; r++){
      var g = function(k){ return idx[k] != null ? String(rows[r][idx[k]] || "").trim() : ""; };
      var nm = g("name");
      if(!nm){ skipped++; continue; }
      var no = Number(String(g("no")).replace(/[^0-9]/g, "")) || r;
      if(seen[no]){ skipped++; continue; }
      seen[no] = true;
      out.push({ no:no, name:nm, gender:g("gender"), dropoff:g("dropoff"), allergy:g("allergy"), guardian:g("guardian"), phone:g("phone"), memo:g("memo") });
    }
    if(!out.length) return { ok:false, msg:"학생 줄을 읽지 못했어요. ‘이름’ 열을 확인해 주세요." };
    out.sort(function(a, b){ return a.no - b.no; });
    saveLocalStu(out, false);
    return { ok:true, n: out.length, skipped: skipped };
  }
  function dropoffInfo(raw){
    var s = String(raw || "").trim(); if(!s) return null;
    var m = s.match(/^(정문|돌봄교실|늘봄교실|방과후교실|돌봄|늘봄|방과후)\s*(?:[:：]|[(（])?\s*(.*?)\s*[)）]?$/);
    var way = m ? m[1] : s, subj = m ? m[2] : "";
    var norm = way === "돌봄" ? "돌봄교실" : way === "늘봄" ? "늘봄교실" : way === "방과후" ? "방과후교실" : way;
    var ic = { "정문":"🚪", "돌봄교실":"🏠", "늘봄교실":"🌤", "방과후교실":"🎒" }[norm] || "🚸";
    var subs = subj ? subj.split(/[,·+]/).map(function(x){ return x.trim(); }).filter(Boolean) : [];
    return { way: norm, ic: ic, subs: subs };
  }
  function quarterOfToday(){ var m = NOW_D.getMonth() + 1; return m >= 3 && m <= 5 ? 1 : m >= 6 && m <= 8 ? 2 : m >= 9 && m <= 11 ? 3 : 4; }

  /* ============================================================
     출결 도우미 — 학급일지와 같은 규칙·같은 글 모양
     ============================================================ */
  function isHolidayISO(key){
    if(KR_HOLIDAY_DATE[key] || KR_HOLIDAY_TEMP[key]) return true;
    if(KR_HOLIDAY_FIXED[String(key).slice(5)]) return true;
    if(KR_HOLIDAYS[key]) return true;
    return false;
  }
  function acadDays(){
    var a = (DB && DB.settings && DB.settings.acad) || {};
    var list = Array.isArray(a.days) ? a.days : [];
    return list.filter(function(k){ return /^\d{4}-\d{2}-\d{2}$/.test(String(k || "")); });
  }
  function acadYearBase(){ var m = NOW_D.getMonth() + 1; return m >= 3 ? NOW_D.getFullYear() : NOW_D.getFullYear() - 1; }
  function isSchoolDayISO(key){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ""))) return false;
    var wd = parseISO(key).getDay();
    if(wd === 0 || wd === 6) return false;
    if(isHolidayISO(key)) return false;
    if(acadDays().indexOf(key) >= 0) return false;
    return true;
  }
  function weekdaysBetween(a, b){
    if(!a || !b || b < a) return [];
    var out = [], d = parseISO(a), last = parseISO(b);
    while(d.getTime() <= last.getTime()){
      var k = iso(d);
      if(isSchoolDayISO(k)) out.push(k);
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  function schoolDaysBack(n){
    var out = [], d = parseISO(TODAY_ISO);
    while(out.length < n){
      var wd = d.getDay();
      if(wd !== 0 && wd !== 6 && !isHolidayISO(iso(d)) && acadDays().indexOf(iso(d)) < 0) out.unshift(iso(d));
      d.setDate(d.getDate() - 1);
    }
    return out;
  }
  function parseShortDateToken(tok){
    var m = String(tok || "").match(/^(\d{2,4})\.(\d{1,2})\.(\d{1,2})\.?$/);
    if(!m) return null;
    var y = m[1].length === 2 ? ("20" + m[1]) : m[1];
    return y + "-" + pad(Number(m[2])) + "-" + pad(Number(m[3]));
  }
  function wzFmtShort(k){ return String(k || "").slice(2).replace(/-/g, ".") + "."; }
  function parseAttRange(a){
    var src = (a && ((a.sub || "") + " " + (a.reason || ""))) || "";
    var m = src.match(/(\d{2,4}\.\d{1,2}\.\d{1,2}\.?)\s*~\s*(\d{2,4}\.\d{1,2}\.\d{1,2}\.?)/);
    if(!m) return null;
    var s = parseShortDateToken(m[1]), e = parseShortDateToken(m[2]);
    if(s && e && e >= s) return { start: s, end: e };
    return null;
  }
  /* r6 — 체험학습 기록 해석 보강: 옛 형식(전일체험/반일체험 접두어 없음 · field* 속성 없음)과
     날짜 표기(26.12.28. / 2026-12-28) 모두 읽어요. trip = { start, end, days, dest, kind } */
  var FIELD_RANGE_RE = /(\d{2,4})[.\-](\d{1,2})[.\-](\d{1,2})\.?\s*~\s*(\d{2,4})[.\-](\d{1,2})[.\-](\d{1,2})\.?/;
  function fieldTokIso(y, m, d){
    y = String(y || ""); if(y.length === 2) y = "20" + y;
    var mm = Number(m), dd = Number(d), yy = Number(y);
    if(!(yy >= 2000 && yy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31)) return null;
    return y + "-" + pad(mm) + "-" + pad(dd);
  }
  function parseFieldRecord(a){
    var s = String((a && a.sub) || "");
    var m = s.match(/^\s*(전일체험|반일체험)\s*·\s*/);
    var kind = m ? m[1] : (s.indexOf("반일") >= 0 ? "반일체험" : "전일체험");
    var body = m ? s.slice(m[0].length) : s;
    var r = body.match(FIELD_RANGE_RE);
    if(!r) return null;
    var start = fieldTokIso(r[1], r[2], r[3]), end = fieldTokIso(r[4], r[5], r[6]);
    if(!start || !end) return null;
    /* 일수는 속성 → ‘(N일간)’ 문구 순으로 — 없으면 "" 로 두고 fieldDaysOfRec 이 기간으로 셉니다 */
    var days = (a && Number(a.fieldDays) > 0) ? String(a.fieldDays)
             : ((/\(\s*([\d.]+)\s*일간/.exec(s) || [])[1] || "");
    var dest = ((/\)\s*·\s*([^()]+)$/.exec(s) || [])[1] || "").trim();
    return { kind: kind, start: start, end: end, days: days, dest: dest };
  }
  function fieldSpanOf(a){
    if(!a) return null;
    var s = parseShortDateToken(String(a.fieldStart || "").trim());
    var e = parseShortDateToken(String(a.fieldEnd || "").trim()) || s;
    if(s && e && e >= s) return { start: s, end: e };
    return null;
  }
  /* r4 — 출결 수정으로 여러 날(기간)이 된 결석·지각·조퇴 등: 기간 첫 수업일에 한 건만 저장(start~end·days) */
  function attPeriodOf(a){
    if(!a || !a.start || !a.end) return null;
    var s = String(a.start), e = String(a.end);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e) || e < s) return null;
    var days = Array.isArray(a.days) ? a.days.filter(function(k){ return /^\d{4}-\d{2}-\d{2}$/.test(String(k || "")); }) : weekdaysBetween(s, e);
    return { start: s, end: e, days: days };
  }
  function attSpanOf(a){
    if(a && a.s === "field"){ var f = fieldSpanOf(a); if(f) return f; }
    var pp = attPeriodOf(a);
    if(pp) return { start: pp.start, end: pp.end };
    return parseAttRange(a);
  }
  function dayOf(k){ return DB.days[k] || null; }
  function ensureDay(k){ if(!DB.days[k]) DB.days[k] = blankDay(); return DB.days[k]; }
  function attMap(key){
    var m = new Map();
    var d = DB.days[key];
    (d ? d.attendance : []).forEach(function(a){ m.set(Number(a.no), a); });
    return m;
  }
  function attEntriesForDate(isoKey){
    var rec = dayOf(isoKey);
    var schoolDay = isSchoolDayISO(isoKey);
    var direct = [];
    ((rec && rec.attendance) || []).forEach(function(a){
      var sp = (a && a.s === "field") ? attSpanOf(a) : null;
      if(sp){
        if(!schoolDay) return;
        if(isoKey < sp.start || isoKey > sp.end) return;
      }
      direct.push(Object.assign({}, a, { _srcDate: isoKey, _isSpan: false }));
    });
    var seen = {};
    direct.forEach(function(a){ seen[Number(a.no)] = true; });
    if(!schoolDay) return direct;
    Object.keys(DB.days || {}).sort().forEach(function(srcIso){
      if(srcIso === isoKey) return;
      var day = DB.days[srcIso];
      if(!day || !day.attendance) return;
      day.attendance.forEach(function(a){
        if(seen[Number(a.no)]) return;
        var rng = attSpanOf(a);
        if(!rng || isoKey < rng.start || isoKey > rng.end) return;
        if(a.excludedDates && a.excludedDates.indexOf(isoKey) >= 0) return;
        seen[Number(a.no)] = true;
        direct.push(Object.assign({}, a, { _srcDate: srcIso, _isSpan: true }));
      });
    });
    direct.sort(function(a, b){ return Number(a.no) - Number(b.no); });
    return direct;
  }
  function attEffMap(key){
    var m = new Map();
    attEntriesForDate(key).forEach(function(a){ if(!m.has(Number(a.no))) m.set(Number(a.no), a); });
    return m;
  }
  function bucketOf(s, sub){
    if(s === "field") return "field";
    if(s === "abs" && (sub === "체험학습")) return "field";
    if(s === "early" && sub === "반일체험") return "field";
    return s;
  }
  function attCounts(key){
    var c = { att:0, late:0, early:0, abs:0, field:0 };
    var ex = attEffMap(key);
    (DB.students || []).forEach(function(st){
      var a = ex.get(Number(st.no));
      var b = a ? bucketOf(a.s, a.sub) : "att";
      if(c[b] == null) b = "att";
      c[b]++;
    });
    return c;
  }
  function presentOf(c){ return c.att + c.late + c.early + c.field; }
  function pct(a, b){ return b ? a / b * 100 : 0; }
  function schoolDaysOfMonth(y, m){
    var out = [], d = new Date(y, m, 1);
    while(d.getMonth() === m){
      var k = iso(d);
      if(k <= TODAY_ISO && isSchoolDayISO(k)) out.push(k);
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  function monthTotals(y, m){
    var t = { att:0, late:0, early:0, abs:0, field:0 };
    schoolDaysOfMonth(y, m).forEach(function(k){
      var c = attCounts(k);
      SORDER.forEach(function(s){ t[s] += c[s]; });
    });
    return t;
  }
  function setAttendance(key, no, s, sub, reason, extra, noSave, time){
    var rec = ensureDay(key);
    var i = -1;
    for(var k = 0; k < rec.attendance.length; k++){ if(Number(rec.attendance[k].no) === Number(no)){ i = k; break; } }
    if(s === "att"){
      if(i >= 0) rec.attendance.splice(i, 1);
      i = -1;
    } else if(i >= 0){
      rec.attendance[i].s = s; rec.attendance[i].sub = sub || ""; rec.attendance[i].reason = reason || "";
      if(!time) delete rec.attendance[i].time;
    } else {
      rec.attendance.push({ no:Number(no), s:s, sub:sub || "", reason:reason || "" });
      i = rec.attendance.length - 1;
    }
    if(i >= 0){
      var itm = rec.attendance[i];
      if((s === "late" || s === "early") && time) itm.time = String(time); else delete itm.time;
      if(extra){
        itm.fieldKind = extra.fieldKind || "전일체험"; itm.fieldStart = extra.fieldStart || ""; itm.fieldEnd = extra.fieldEnd || "";
        itm.fieldDays = Number(extra.fieldDays) > 0 ? Number(extra.fieldDays) : 1; itm.fieldDest = extra.fieldDest || "";
      } else if(s !== "field"){
        delete itm.fieldKind; delete itm.fieldStart; delete itm.fieldEnd; delete itm.fieldDays; delete itm.fieldDest;
      }
    }
    rec.attendance.sort(function(a, b){ return Number(a.no) - Number(b.no); });
    if(!noSave) save();
  }
  function setAttPeriod(key, no, period, excludedDates){
    var rec = dayOf(key); if(!rec || !rec.attendance) return;
    var it = null;
    for(var i = 0; i < rec.attendance.length; i++){ if(Number(rec.attendance[i].no) === Number(no)){ it = rec.attendance[i]; break; } }
    if(!it) return;
    if(period && period.start && period.end && period.end > period.start){
      it.start = period.start; it.end = period.end;
      it.days = (period.days || weekdaysBetween(period.start, period.end)).slice();
      if(Array.isArray(excludedDates) && excludedDates.length){
        var ex = excludedDates.filter(function(k){ return k > period.start && k <= period.end; });
        if(ex.length) it.excludedDates = ex; else delete it.excludedDates;
      } else delete it.excludedDates;
    } else {
      delete it.start; delete it.end; delete it.days;
      if(!Array.isArray(it.excludedDates) || !it.excludedDates.length) delete it.excludedDates;
    }
  }
  function setAttDocs(key, no, docs){
    var rec = ensureDay(key);
    for(var i = 0; i < rec.attendance.length; i++){
      if(Number(rec.attendance[i].no) === Number(no)){ rec.attendance[i].docs = Object.assign({}, docs || {}); return; }
    }
  }
  function docKindOf(a){
    var b = bucketOf(a.s, a.sub);
    if(b === "abs") return "abs";
    if(b === "field") return "field";
    if(b === "late" || b === "early") return "none";
    return "other";
  }
  function isDocMissing(r){
    var d = r.docs || {}, k = docKindOf(r);
    if(k === "none") return false;
    if(k === "abs") return !d.paper || !d.proof || d.proof === "none";
    if(k === "field") return !d.apply || !d.report;
    return !d.paper;
  }
  function docWord(a){
    var b = bucketOf(a.s, a.sub);
    if(b === "field") return "신청서";
    /* 2026-12-28 r3 — 지각·조퇴는 진단서가 아니라 확인서 (병지각·병조퇴도 확인서 · 결석 서류와 구분) */
    if(b === "late" || b === "early") return "확인서";
    return "서류";
  }
  /* 지각·조퇴 확인서는 기록용 체크 — docs.paper 로 제출/미제출을 보여 주고,
     서류 미제출(isDocMissing)에는 세지 않아요 (학급일지 r24 와 같은 규칙) */
  function docDone(a){
    var b = bucketOf(a.s, a.sub);
    if(b === "late" || b === "early") return !!(a.docs && a.docs.paper);
    return !isDocMissing(a);
  }
  function fieldDaysOfRec(a){
    if(a && Number(a.fieldDays) > 0) return Number(a.fieldDays);
    var pr = parseFieldRecord(a);
    if(pr && Number(pr.days) > 0) return Number(pr.days);
    if(a && (a.s === "early" || String(a.sub || "").indexOf("반일") >= 0 || a.fieldKind === "반일체험")) return 0.5;
    /* r6 — 일수 표기가 없는 옛 기록(fieldDays 없음 · sub 에 ‘(N일간)’ 없음)은 기간의 수업일 수로 */
    var sp = fieldSpanIsoOf(a, null);
    if(sp && sp.start && sp.end && sp.end > sp.start){
      var n = weekdaysBetween(sp.start, sp.end).length;
      if(n > 0) return n;
    }
    return 1;
  }
  function fieldIsoOf(v){
    var s = String(v || "").trim();
    if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return parseShortDateToken(s);
  }
  function fieldSpanIsoOf(a, fallbackIso){
    var pr = parseFieldRecord(a);
    var s = fieldIsoOf(a && a.fieldStart) || fieldIsoOf(pr && pr.start) || fieldIsoOf(fallbackIso);
    var e = fieldIsoOf(a && a.fieldEnd) || fieldIsoOf(pr && pr.end) || s;
    if(s && e && e < s) e = s;
    return { start: s || "", end: e || s || "" };
  }
  function fieldDestOf(a){
    var d = String((a && a.fieldDest) || "").trim();
    if(d) return d;
    var pr = parseFieldRecord(a);
    return pr ? String(pr.dest || "").trim() : "";
  }
  function fieldDayLabel(n){
    var v = Math.round((Number(n) || 0) * 10) / 10;
    return (Math.abs(v % 1) < 0.001) ? String(Math.round(v)) : v.toFixed(1);
  }
  function schoolYearBounds(k){
    var y = Number((k || TODAY_ISO).slice(0, 4)), m = Number((k || TODAY_ISO).slice(5, 7));
    var sy = m >= 3 ? y : y - 1;
    return { start: sy + "-03-01", end: (sy + 1) + "-02-29" };
  }
  /* r6 — 같은 기간 기록이 여러 날에 중복 저장돼 있어도 누적은 한 번만 세게 기간 키를 만듭니다 */
  function fieldSpanKey(a){
    var sp = fieldSpanIsoOf(a, null);
    if(!sp || !sp.start || !sp.end) return "";
    return sp.start + "|" + sp.end;
  }
  /* r6 — 기간에서 뺀 날(excludedDates)은 누적에서도 덜어요 */
  function fieldUsedDays(a){
    var d = fieldDaysOfRec(a);
    var ex = (a && Array.isArray(a.excludedDates)) ? a.excludedDates : [];
    if(!ex.length) return d;
    var sp = fieldSpanIsoOf(a, null);
    if(!sp || !sp.start || !sp.end) return d;
    var cut = 0;
    ex.forEach(function(k){ if(k >= sp.start && k <= sp.end && isSchoolDayISO(k)) cut++; });
    if(!cut) return d;
    return Math.max(0, Math.round((d - cut) * 10) / 10);
  }
  function calcFieldAccDays(no, refIso, excludeIso, excludeSpanKey){
    var b = schoolYearBounds(refIso), sum = 0, noN = Number(no), seenSpan = {};
    Object.keys(DB.days).sort().forEach(function(k){
      if(k === excludeIso) return;
      var arr = (DB.days[k] && DB.days[k].attendance) || [];
      arr.forEach(function(a){
        if(Number(a.no) !== noN || bucketOf(a.s, a.sub) !== "field") return;
        var sk = fieldSpanKey(a);
        if(sk){
          if(sk === excludeSpanKey || seenSpan[sk]) return;
          var spStart = sk.split("|")[0];
          if(spStart < b.start || spStart > b.end) return;      /* 기간 기록은 기간 시작일로 학년도를 가려요 */
          seenSpan[sk] = true;
        } else if(k < b.start || k > b.end) return;
        sum += fieldUsedDays(a);
      });
    });
    return Math.round(sum * 10) / 10;
  }

  /* ---- v3.6.0 r17 — 학교장허가 교외체험학습 하이톡 승인 문구 ---- */
  function fieldHiTalkText(a, srcIso, no){
    var rec = a || {};
    var sp = fieldSpanIsoOf(rec, srcIso);
    var days = fieldUsedDays(rec);
    var dest = fieldDestOf(rec);
    var sIso = sp.start || srcIso || TODAY_ISO;
    var eIso = sp.end || sIso;
    function md(k){ var d = parseISO(k); return (d.getMonth() + 1) + "/" + d.getDate(); }
    var period = (sIso && eIso && eIso !== sIso) ? (md(sIso) + "~" + md(eIso)) : md(sIso);
    period += "(" + fieldDayLabel(days) + "일간)";
    var noN = Number(no != null ? no : rec.no);
    var baseAcc = 0;
    /* r6 — 지금 복사하는 이 기록이 다른 날에도 중복 저장돼 있으면 같이 빼요(span 키) */
    try{ baseAcc = calcFieldAccDays(noN, sIso, srcIso || sIso, fieldSpanKey(rec)); }catch(e){ baseAcc = 0; }
    var acc = Math.round((baseAcc + days) * 10) / 10;
    return [
      "<학교장허가 교외체험학습>",
      "기간 : " + period,
      "목적지 : " + (dest || "(목적지 입력)"),
      "",
      "* 금회까지 누적 사용 기간 : " + fieldDayLabel(acc) + "일",
      "* 목적지가 해외인 경우에는 보고서 제출 시, 항공권(원본, 사본, 사진으로 찍어서 하이톡으로 전송 모두 가능)을 첨부하여야 합니다.",
      "* 체험학습 일정을 하이클래스 '출결알리기' 메뉴에 업로드 해주세요."
    ].join("\n");
  }

  /* ---- v3.6.0 r19 — 경조사(가족상 · 결혼) 안내 문구 ---- */
  var EVENT_REASON_PRESETS = ["조부모상","외조부모상","부모상","증조부모상","외증조부모상","형제·자매상","형제·자매 결혼","결혼"];
  /* ---- 2026-12-28 r4 — 자주 쓰는 사유 ⚙️ 편집 (학급일지와 같은 DB.settings.freqReasons 키) ----
     · 경조사(결석+경조사) → abs_event · 결석(병결) → abs · 지각 → late · 조퇴 → early
     · 저장한 목록은 같은 드라이브 백업 설정(freqReasons)에 실려 학급일지와 서로 따라와요 */
  function reasonKey(){
    return (wz.status === "abs" && wz.sub === "경조사") ? "abs_event" : wz.status;
  }
  function freqReasons(key){
    var store = (DB.settings && DB.settings.freqReasons) || {};
    if(Array.isArray(store[key])) return store[key].slice();
    if(key === "abs_event") return EVENT_REASON_PRESETS.slice();
    return (REASONS[key] || []).slice();
  }
  function saveFreqReasons(key, list){
    DB.settings.freqReasons = DB.settings.freqReasons || {};
    DB.settings.freqReasons[key] = list.slice();
    save();
  }
  function addFreqReason(){
    var inp = $("#wzAddInput");
    var v = (inp && inp.value || "").replace(/\s+/g, " ").trim();
    if(!v){ if(inp) inp.focus(); return; }
    var key = reasonKey();
    var list = freqReasons(key);
    if(list.indexOf(v) >= 0){ toast("‘" + v + "’ 는 이미 있어요."); if(inp) inp.value = ""; return; }
    list.push(v);
    saveFreqReasons(key, list);
    wz.reason = v; wz.reasonCustom = "";
    if(inp) inp.value = "";
    renderWizard();
    toast("자주 쓰는 사유에 ‘" + v + "’ 를 더했어요.");
  }
  function removeFreqReason(name){
    var key = reasonKey();
    var list = freqReasons(key).filter(function(x){ return x !== name; });
    saveFreqReasons(key, list);
    if(wz.reason === name) wz.reason = "";
    renderWizard();
    toast("‘" + name + "’ 를 자주 쓰는 사유에서 지웠어요.");
  }
  var EVENT_BEREAVE_RE = /(부모|조부모|외조부모|증조부모|외증조부모|형제|자매|가족|친족)상|장례|부고|별세|사망|조문/;
  var EVENT_MARRIAGE_RE = /결혼|혼인|혼례/;
  function eventReasonText(a){ return String((a && a.reason) || "").trim(); }
  function eventGuideKind(a){
    var r = eventReasonText(a);
    if(EVENT_MARRIAGE_RE.test(r)) return "marriage";
    if(!r) return "bereavement";
    if(EVENT_BEREAVE_RE.test(r)) return "bereavement";
    return "";
  }
  function isEventGuide(a){ return !!(a && a.s === "abs" && a.sub === "경조사" && eventGuideKind(a)); }
  function eventBtnLabel(a){ return eventGuideKind(a) === "marriage" ? "📋 결혼 안내" : "📋 가족상 안내"; }
  function eventStepSchoolDay(key, dir){
    var d = parseISO(key);
    for(var i = 0; i < 120; i++){
      d.setDate(d.getDate() + dir);
      var k = iso(d);
      if(isSchoolDayISO(k)) return k;
    }
    return null;
  }
  function eventSameRun(a, b){
    if(!a || !b) return false;
    if(a.s !== "abs" || b.s !== "abs") return false;
    if(String(a.sub || "").trim() !== "경조사" || String(b.sub || "").trim() !== "경조사") return false;
    if(eventReasonText(a) !== eventReasonText(b)) return false;
    if(eventGuideKind(a) !== eventGuideKind(b)) return false;
    return true;
  }
  function eventRunSpan(a, srcKey, no){
    var key = srcKey || TODAY_ISO;
    var start = key, end = key, n = 1, k, guard;
    k = eventStepSchoolDay(key, -1); guard = 0;
    while(k && guard < 60){ if(!eventSameRun(a, attEffMap(k).get(Number(no)))) break; start = k; n++; guard++; k = eventStepSchoolDay(k, -1); }
    k = eventStepSchoolDay(key, 1); guard = 0;
    while(k && guard < 60){ if(!eventSameRun(a, attEffMap(k).get(Number(no)))) break; end = k; n++; guard++; k = eventStepSchoolDay(k, 1); }
    return { start: start, end: end, days: n };
  }
  function mmddDow(key){ var d = parseISO(key); return (d.getMonth() + 1) + "/" + d.getDate() + "(" + DOW[d.getDay()] + ")"; }
  function eventPeriodLine(sp){ return mmddDow(sp.start) + (sp.end && sp.end !== sp.start ? " ~ " + mmddDow(sp.end) : "") + " (" + sp.days + "일간)"; }
  function eventHiTalkText(a, srcKey, no, kindOverride){
    var rec = a || {};
    var kind = (kindOverride === "marriage" || kindOverride === "bereavement") ? kindOverride : (eventGuideKind(rec) || "bereavement");
    var sp = eventRunSpan(rec, srcKey, no != null ? no : rec.no);
    var per = eventPeriodLine(sp);
    var reason = eventReasonText(rec);
    var reasonTxt = reason || (kind === "marriage" ? "(예: 형제·자매 결혼 등)" : "(예: 조부모상, 외조부모상, 부모상 등)");
    if(kind === "marriage"){
      return [
        "<경조사 출석인정결석 안내>",
        "기간 : " + per,
        "사유 : " + reasonTxt,
        "",
        "────────────",
        "▶ 제출 서류 (등교 시 실물 제출)",
        "  • 청첩장 등",
        "  ※ 사진 전송 불가, 학생 편으로 실물 제출",
        "",
        "▶ 출석인정 일수 안내",
        "  • 형제, 자매, 부, 모 결혼 : 1일",
        "  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)",
        "  ※ 원격지일 경우 왕복 소요 일수 가산 가능",
        "",
        "▶ 하이클래스 등록",
        "  • 하이클래스 '출결알리기' 메뉴에 결석 일정 업로드",
        "────────────",
        "",
        "가족의 경사를 축하합니다."
      ].join("\n");
    }
    return [
      "<경조사 출석인정결석 안내>",
      "기간 : " + per,
      "사유 : " + reasonTxt,
      "",
      "────────────",
      " 제출 서류 (등교 시 실물 제출)",
      "  • 사망진단서(원본 또는 사본) 등",
      "  ※ 사진 전송 불가, 학생 편으로 실물 제출",
      "",
      "▶ 출석인정 일수 안내",
      "  • 부모, 조부모, 외조부모 : 5일",
      "  • 증조부모, 외증조부모 / 형제·자매(배우자) : 3일",
      "  ※ 토/일요일, 재량휴업일, 공휴일은 일수 제외 (연속된 결석일만 인정)",
      "  ※ 원격지일 경우 왕복 소요 일수 가산 가능",
      "",
      "▶ 하이클래스 등록",
      "  • 하이클래스 '출결알리기' 메뉴에 결석 일정 업로드",
      "────────────",
      "",
      "삼가 고인의 명복을 빕니다."
    ].join("\n");
  }

  /* ============================================================
     v1.1.0 r5 — 🏥 법정감염병 출석인정결석 안내 문구 (학급일지 r30 과 같은 양식)
     · 결석(abs) + 법정전염병(sub, 옛 인정 포함)이고 사유가 감염병 관련(독감 · 코로나19 · 수두 · 전염성 눈병 등)
       이거나 비어 있을 때 안내해요 (그 밖의 사유는 안내하지 않아요)
     · 기간은 같은 학생 · 같은 사유 법정전염병 결석이 이어진 수업일의 시작~끝(기간 기록 포함)
       하루면 ‘M/D(요일) ~ (완치 시까지)’ · 이어지는 여러 날이면 ‘M/D(요일) ~ M/D(요일) (N일간)’
     · 병명은 사유에서 — ‘법정감염병(독감)’ → ‘독감’ · ‘법정감염병’만 있거나 비어 있으면 빈칸
     · ○○(이)는 보관함과 같은 이름 도우미(noticeWithName)로 학생 이름(받침에 맞게 ‘이’)을 채워요
     ============================================================ */
  var INFECT_GENERIC_RE = /^(법정\s*감염병|감염병|법정감염|법정전염병|인정|출석인정|출석인정결석|결석)$/;
  var INFECT_KEY_RE = /법정\s*감염병|법정전염병|감염|독감|인플루엔자|코로나|COVID|수두|유행성|이하선염|볼거리|홍역|풍진|백일해|결핵|성홍열|수족구|눈병|결막염|장염|노로|로타|RSV|폐렴|마이코|아데노|헤르판지나|칼리시|메르스|엠폭스|원숭이두창|뎅기|말라리아|간염|장티푸스|파라티푸스|세균성이질|콜레라|쯔쯔가무시|렙토스피라|브루셀라|탄저|광견병|파상풍|디프테리아|한센|공수병|규폐증|중증급성호흡기/;
  function infectReasonText(a){ return String((a && a.reason) || "").trim(); }
  function isInfectReason(reason){
    var r = String(reason == null ? "" : reason).trim();
    if(!r) return true;
    if(INFECT_GENERIC_RE.test(r)) return true;
    return INFECT_KEY_RE.test(r);
  }
  function isInfectGuide(a){
    return !!(a && a.s === "abs" && isLegalInfectSub(a.sub) && isInfectReason(infectReasonText(a)));
  }
  function infectDiseaseName(a){
    var r = infectReasonText(a);
    if(!r) return "";
    if(INFECT_GENERIC_RE.test(r)) return "";
    var m = r.match(/^(?:법정\s*감염병|법정전염병|감염병)\s*[\(\[]\s*(.*?)\s*[\)\]]\s*$/);
    if(m) return m[1].trim();
    m = r.match(/^(?:법정\s*감염병|법정전염병|감염병)\s*[-:·\/]?\s*(.+)$/);
    if(m) return m[1].trim();
    return r;
  }
  function infectSameRun(a, b){
    if(!a || !b) return false;
    if(a.s !== "abs" || b.s !== "abs") return false;
    if(!isLegalInfectSub(a.sub) || !isLegalInfectSub(b.sub)) return false;
    if(infectReasonText(a) !== infectReasonText(b)) return false;
    return isInfectReason(infectReasonText(a));
  }
  function infectRunSpan(a, srcKey, no){
    var key = srcKey || TODAY_ISO;
    var start = key, end = key, n = 1, k, guard;
    k = eventStepSchoolDay(key, -1); guard = 0;
    while(k && guard < 60){ if(!infectSameRun(a, attEffMap(k).get(Number(no)))) break; start = k; n++; guard++; k = eventStepSchoolDay(k, -1); }
    k = eventStepSchoolDay(key, 1); guard = 0;
    while(k && guard < 60){ if(!infectSameRun(a, attEffMap(k).get(Number(no)))) break; end = k; n++; guard++; k = eventStepSchoolDay(k, 1); }
    return { start: start, end: end, days: n };
  }
  function infectPeriodLine(sp){
    if(sp.end && sp.end !== sp.start && sp.days > 1)
      return mmddDow(sp.start) + " ~ " + mmddDow(sp.end) + " (" + sp.days + "일간)";
    return mmddDow(sp.start) + " ~ (완치 시까지)";
  }
  function infectCardPeriod(sp){
    if(sp.end && sp.end !== sp.start && sp.days > 1)
      return mmddDow(sp.start) + " ~ " + mmddDow(sp.end) + " · " + sp.days + "일간";
    return mmddDow(sp.start) + " ~ 완치 시까지";
  }
  function infectHiTalkText(a, srcKey, no, keepPlaceholder){
    var rec = a || {};
    var n = no != null ? no : rec.no;
    var sp = infectRunSpan(rec, srcKey, n);
    var dis = infectDiseaseName(rec);
    var tail = keepPlaceholder ? "○○(이)의 빠른 쾌유를 바랍니다."
      : noticeWithName("○○(이)의 빠른 쾌유를 바랍니다.", nameOf(n));
    return [
      "<법정감염병 출석인정결석 안내>",
      "기간 : " + infectPeriodLine(sp),
      "병명 : " + dis,
      "",
      "────────────",
      "▶ 제출 서류",
      " 1. 학교 결석계",
      " 2. 증빙서류 : 진단서, 진료확인서, 처방전 중 택 1",
      "    ※ 병명과 격리(진료) 기간이 반드시 기재되어야 함.",
      "     ※ 의심 증상일부터 완치일까지 출석인정 가능.",
      "     ※ 사진 전송 불가, 학생 편으로 실물 제출.",
      "",
      "▶ 하이클래스 등록",
      "  • 하이클래스 '출결알리기' 메뉴에 결석 일정 업로드",
      "────────────",
      "",
      tail
    ].join("\n");
  }
  function infectBtnLabel(){ return "🏥 감염병 안내"; }

  /* ============================================================
     v3.6.0 r20 — 자주 쓰는 안내 문구 보관함 (학교안전공제회 기본 탑재)
     ============================================================ */
  var NT_DEFAULT_ID = "nt-schoolsafe-claim";
  function noticeDefaultBody(){
    return [
      "안녕하세요?",
      "학교안전공제회 보상 청구 및 서류 제출과 관련하여 안내드립니다.",
      "",
      "[자료 업로드 방법]",
      "1. 학교안전공제회 홈페이지(https://www.schoolsafe.or.kr/school/login.do) 접속 → '학부모 로그인' 후 해당 내용 입력",
      "2. 병원 진료 후 관련 서류(주민등록등본, 진단서, 통장사본, 진료비 영수증 등) 파일 업로드",
      "",
      "[유의 사항 안내]",
      "• 공제 결정 통보는 학교로 공문으로 발송되며, 심사까지 대략 2~6개월 정도 소요됩니다.",
      "• 제출하신 서류가 미비할 경우 공제회에서 추가 제출 안내가 갈 수 있습니다.",
      "• 공제 심사 기준에 따라 청구하신 금액의 100%가 지급되지 않을 수 있습니다.",
      "",
      "OO(이)의 빠른 쾌유를 바라며, 진행 중 궁금하신 점이 있으시면 언제든 편하게 연락 주세요. 감사합니다."
    ].join("\n");
  }
  function noticeDefaultTemplate(){
    return { id:"nt-schoolsafe-claim", title:"학교안전공제회 보상 청구 안내", cat:"안전·보건", body:noticeDefaultBody(),
             builtin:true, updatedAt:0, deleted:false, delAt:0 };
  }
  function normNoticeTpl(t){
    var o = (t && typeof t === "object") ? t : {};
    return {
      id: String(o.id || ("nt" + Date.now() + "_" + Math.random().toString(36).slice(2, 6))),
      title: String(o.title == null ? "" : o.title).trim() || "이름 없는 문구",
      cat: String(o.cat == null ? "" : o.cat).trim(),
      body: String(o.body == null ? "" : o.body),
      builtin: !!o.builtin,
      updatedAt: Number(o.updatedAt) || 0,
      deleted: !!o.deleted,
      delAt: Number(o.delAt) || 0
    };
  }
  function noticeLive(){ return (DB.noticeTemplates || []).filter(function(t){ return t && !t.deleted; }); }
  function noticeTplStamp(t){ return Math.max(Number(t && t.updatedAt) || 0, Number(t && t.delAt) || 0); }
  var NT_SURNAMES = "김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편".split("");
  function noticeGivenName(raw){
    var s = String(raw == null ? "" : raw).trim().replace(/\s+/g, "");
    if(!s) return "";
    var chars = Array.from(s);
    if(chars.length >= 3 && /^[가-힣]+$/.test(s) && NT_SURNAMES.indexOf(chars[0]) >= 0) s = chars.slice(1).join("");
    return s;
  }
  function noticeHasBatchim(name){
    var s = String(name || "");
    if(!s) return false;
    var code = s.charAt(s.length - 1).charCodeAt(0);
    if(code < 0xAC00 || code > 0xD7A3) return false;
    return ((code - 0xAC00) % 28) !== 0;
  }
  function noticeWithName(text, rawName){
    var src = String(text == null ? "" : text);
    var nm = noticeGivenName(rawName);
    if(!nm) return src;
    var rep = nm + (noticeHasBatchim(nm) ? "이" : "");
    /* v1.1.0 r5 — ‘OO(이)’ 와 ‘○○(이)’ 둘 다 이름으로 바꿔요 (법정감염병 안내 원문은 ○○ 사용) */
    return src.replace(/OO\(이\)|○○\(이\)/g, rep).replace(/OO|○○/g, rep);
  }
  function noticeDesc(t){
    var lines = String(t.body || "").split("\n").map(function(x){ return x.trim(); }).filter(Boolean);
    for(var i = 0; i < lines.length; i++){
      if(/^(안녕하세요\??|감사합니다\.?)$/.test(lines[i])) continue;
      return lines[i].slice(0, 40);
    }
    return t.cat || "안내 문구";
  }

  /* ============================================================
     시트 · 토스트 · 클립보드 · 확인창
     ============================================================ */
  var sheetZ = 60;
  function openSheet(id){ var el = $("#" + id); if(el){ sheetZ = Math.min(sheetZ + 1, 190); el.style.zIndex = sheetZ; el.hidden = false; } }
  function closeSheet(id){ var el = $("#" + id); if(el) el.hidden = true; }
  var confirmCb = null;
  function askConfirm(title, msg, cb, okLabel, icon){
    $("#cfTitle").textContent = title;
    $("#cfMsg").textContent = msg;
    $("#cfOk").textContent = okLabel || "지우기";
    $("#cfIcon").textContent = icon || "🗑️";
    confirmCb = cb || null;
    openSheet("confirmSheet");
  }
  var lastCopied = "";
  function copyTextWithToast(txt, okMsg, failMsg){
    lastCopied = String(txt == null ? "" : txt);
    function report(ok){ toast(ok ? (okMsg || "복사했어요") : (failMsg || "복사하지 못했어요"), 2000); return ok; }
    function legacy(){
      var ta = document.createElement("textarea");
      ta.value = txt; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:12pt";
      document.body.appendChild(ta);
      var ok = false;
      try{ ta.focus(); ta.select(); ta.setSelectionRange(0, String(txt).length); ok = document.execCommand("copy"); }catch(e){ ok = false; }
      document.body.removeChild(ta);
      return report(ok);
    }
    if(navigator.clipboard && navigator.clipboard.writeText){
      try{ navigator.clipboard.writeText(String(txt)).then(function(){ report(true); }, function(){ legacy(); }); return; }catch(e){ legacy(); return; }
    }
    legacy();
  }
  function downloadText(name, text, mime){
    try{
      var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function(){ try{ URL.revokeObjectURL(a.href); }catch(e){} try{ document.body.removeChild(a); }catch(e){} }, 400);
      return true;
    }catch(e){ return false; }
  }

  /* ============================================================
     화면 전환 · 헤더 · 동기화 배지
     ============================================================ */
  var currentTab = "att";
  function showTab(name, opts){
    if(!/^(att|counsel|todo|tools)$/.test(String(name))) name = "att";
    currentTab = name;
    $$(".screen").forEach(function(s){ s.classList.toggle("on", s.dataset.scr === name); });
    $$(".bnav-btn").forEach(function(b){ var on = b.dataset.go === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    var st = $("#stage"); if(st) st.scrollTop = 0;
    if(!(opts && opts.noSave)){ try{ sessionStorage.setItem(UI_KEY, JSON.stringify({ tab: name })); }catch(e){} }
  }
  function uiReadTab(){
    try{ var s = JSON.parse(sessionStorage.getItem(UI_KEY) || "null"); if(s && /^(att|counsel|todo|tools)$/.test(String(s.tab))) return s.tab; }catch(e){}
    return "att";
  }
  function renderHeader(){
    $("#classBadge").textContent = DB.className || "우리 반";
    $("#headDate").textContent = koDate(TODAY_ISO);
  }
  function isSyncReady(){ return !!(sheetUrl() && syncToken()); }
  function syncRelTime(){
    var t = lastCloudOkAt || Number((DB.meta && DB.meta.lastSyncAt) || 0);
    if(!t) return "";
    var diff = Date.now() - t;
    if(diff < 0) diff = 0;
    if(diff < 60000) return "방금 저장";
    if(diff < 3600000) return Math.max(1, Math.round(diff / 60000)) + "분 전 저장";
    if(diff < 86400000) return Math.round(diff / 3600000) + "시간 전 저장";
    return "저장됨";
  }
  function renderSyncBadge(){
    var el = $("#syncLive"), tx = $("#syncLiveTx");
    if(!el || !tx) return;
    el.classList.remove("off", "warn", "busy");
    /* v1.1.0 — 상단 동기화 상태 한 줄: 미연결 / 동기화 중… / 드라이브 동기화됨 · 방금 저장 */
    if(!sheetUrl()){ el.classList.add("off"); tx.textContent = "미연결 · 이 기기에만 저장"; }
    else if(!syncToken()){ el.classList.add("off"); tx.textContent = "미연결 · 로그인 필요"; }
    else if(cloudBusy){ el.classList.add("busy"); tx.textContent = "동기화 중…"; }
    else if(cloudDirty){ el.classList.add("warn"); tx.textContent = "동기화 대기 중…"; }
    else { var rel = syncRelTime(); tx.textContent = "드라이브 동기화됨" + (rel ? " · " + rel : ""); }
    el.setAttribute("title", tx.textContent);
    /* 화면 아래 동기화 안내 줄 */
    var attN = $("#attSyncNote");
    if(attN) attN.innerHTML = isSyncReady() ? "<b>✓ 저장됨</b> · 태블릿 학급일지 출결 탭에 바로 반영돼요" : "<b>✓ 이 기기에 저장됨</b> · ⚙️ 설정에서 태블릿과 동기화할 수 있어요";
    var cnN = $("#cnSyncNote");
    if(cnN) cnN.innerHTML = isSyncReady() ? "<b>✓ 저장하면</b> 태블릿 상담 탭 · 주간·월간 일지에 바로 들어가요" : "<b>✓ 이 기기에 저장됨</b> · ⚙️ 설정에서 태블릿과 동기화할 수 있어요";
    var memN = $("#memoSyncNote");
    if(memN) memN.innerHTML = isSyncReady() ? "<b>☁ 태블릿</b> 오늘 › 업무 메모 · 교무수첩 › 회의에 함께 담겨요" : "<b>☁ 태블릿</b> 동기화하면 오늘 › 업무 메모 · 교무수첩 › 회의에 함께 담겨요";
  }

  /* ============================================================
     1. 👥 출결 화면
     ============================================================ */
  function attTodayLine2(a, srcKey){
    var b = bucketOf(a.s, a.sub), no = Number(a.no);
    if(b === "field"){
      var sp = fieldSpanIsoOf(a, srcKey);
      var s = sp.start || srcKey, e = sp.end || s;
      var per = s === e ? mdLabel(s) : (mdLabel(s) + "~" + mdLabel(e));
      var dest = fieldDestOf(a) || a.reason || "";
      return per + " (" + fieldDayLabel(fieldDaysOfRec(a)) + "일간)" + (dest ? " · " + dest : "");
    }
    if(isEventGuide(a)){
      var rsp = eventRunSpan(a, srcKey, no);
      var p2 = rsp.start === rsp.end ? mdLabel(rsp.start) : (mdLabel(rsp.start) + "~" + mdLabel(rsp.end));
      return p2 + " (" + rsp.days + "일간) · 출석인정결석";
    }
    if(isInfectGuide(a)){
      var isp = infectRunSpan(a, srcKey, no);
      if(isp.end && isp.end !== isp.start && isp.days > 1) return mdLabel(isp.start) + "~" + mdLabel(isp.end) + " (" + isp.days + "일간) · 출석인정결석";
      return mdLabel(isp.start) + " ~ 완치 시까지 · 출석인정결석";
    }
    var perTxt = attPeriodTxt(a);
    if(b === "abs") return (perTxt || mdLabel(srcKey)) + " · " + (isDocMissing(a) ? "서류 제출 안내가 필요해요" : "서류 제출됨");
    if(b === "late" || b === "early"){
      var tmTxt = a.time ? (String(a.time) + (b === "late" ? " 등교" : " 하교") + " · ") : "";
      return tmTxt + STATUS[a.s].label + " 1회" + (perTxt ? " · " + perTxt : "");
    }
    return perTxt || mdLabel(srcKey);
  }
  /* r4 — 여러 날(기간) 출결의 기간 문구: 12/28~12/29 (2일간) */
  function attPeriodTxt(a){
    var pp = attPeriodOf(a);
    if(!pp || pp.end <= pp.start) return "";
    return mdLabel(pp.start) + "~" + mdLabel(pp.end) + " (" + (pp.days ? pp.days.length : weekdaysBetween(pp.start, pp.end).length) + "일간)";
  }
  function attKindText(a){
    var b = bucketOf(a.s, a.sub);
    if(b === "field") return "체험학습";
    if(a.sub === "경조사") return "경조사" + (a.reason ? " · " + a.reason : "");
    var t = normSubName(a.sub) || (STATUS[a.s] ? STATUS[a.s].label : "");
    if(a.reason) t += " · " + a.reason;
    return t;
  }
  function attBadgeChar(a){
    var b = bucketOf(a.s, a.sub);
    return { field:"체험", abs:"결", late:"지", early:"조" }[b] || (STATUS[a.s] ? STATUS[a.s].short : "출");
  }
  function attOpenAction(a, srcKey, no){
    var b = bucketOf(a.s, a.sub);
    if(b === "field") return '<button class="hitok-btn" type="button" data-hitok="' + esc(srcKey) + '|' + no + '" title="하이톡 승인 문구 복사">📋 승인문구</button>';
    if(isEventGuide(a)) return '<button class="hitok-btn ev" type="button" data-evopen="' + esc(srcKey) + '|' + no + '" title="경조사 안내 문구 복사">' + eventBtnLabel(a) + '</button>';
    if(isInfectGuide(a)) return '<button class="hitok-btn inf" type="button" data-infopen="' + esc(srcKey) + '|' + no + '" title="법정감염병 안내 문구 복사">' + infectBtnLabel() + '</button>';
    var done = docDone(a);
    return '<button class="doc-pill' + (done ? " ok" : "") + '" type="button" data-doctog="' + esc(srcKey) + '|' + no + '|' + esc(a._date || srcKey) + '" title="눌러서 ' + esc(docWord(a)) + ' 제출 여부 바꾸기">' + (done ? "✓ " + docWord(a) + " 제출" : "📎 " + docWord(a) + " 미제출") + '</button>';
  }
  /* 2026-12-28 — 체험학습 신청서 · 보고서 제출 체크 칩 (학급일지 docs.apply · docs.report 와 같은 구조) */
  function attDocChipsHtml(a, srcKey, no){
    var b = bucketOf(a.s, a.sub);
    if(b !== "field") return "";
    var d = a.docs || {};
    return '<button class="doc-pill' + (d.apply ? " ok" : "") + '" type="button" data-doctog="' + esc(srcKey) + '|' + no + '|apply" title="눌러서 신청서 제출 여부 바꾸기">' + (d.apply ? "신청서 제출 ✓" : "신청서 미제출") + '</button>' +
           '<button class="doc-pill' + (d.report ? " ok" : "") + '" type="button" data-doctog="' + esc(srcKey) + '|' + no + '|report" title="눌러서 보고서 제출 여부 바꾸기">' + (d.report ? "보고서 제출 ✓" : "보고서 미제출") + '</button>';
  }
  function attTodayRowHtml(a, srcKey){
    var no = Number(a.no), b = bucketOf(a.s, a.sub), isField = (b === "field");
    return '<li class="att-row' + (isField ? " has-acts" : "") + '" data-att-row="' + esc(srcKey) + '|' + no + '">' +
      '<span class="att-badge ' + b + '">' + attBadgeChar(a) + '</span>' +
      '<div class="row-main"><div class="row-l1"><b>' + esc(no + "번 " + nameOf(no)) + '</b><span class="row-kind">' + esc(attKindText(a)) + '</span></div>' +
      '<div class="row-l2">' + esc(attTodayLine2(a, srcKey)) + '</div></div>' +
      (isField ? '' : attOpenAction(a, srcKey, no)) +
      (isField ? '<div class="row-acts">' + attOpenAction(a, srcKey, no) + attDocChipsHtml(a, srcKey, no) + '</div>' : '') +
    '</li>';
  }
  /* ============================================================
     v1.1.0 r3 — 오늘 한눈에 3줄 요약 배너 (출결 · 서류 · 일정)
     헤더(날짜·동기화 줄) 아래, 오늘 출결 카드 위. 오늘 데이터에서 그때그때 계산해요.
     · 출결: 오늘 적용되는 출결(attEntriesForDate — 기간 기록은 수업일마다 펼침)을 종류별로 묶음
     · 서류: 오늘 출결 중 서류 미제출(isDocMissing 과 같은 규칙)을 학생·서류명으로
     · 일정: 동기화된 업무·학사 일정(DB.events · cal) 중 오늘 것
     ============================================================ */
  function sumNames(names, max){
    names = (names || []).filter(function(n){ return !!n; });
    if(names.length <= max) return names.join("·");
    return names.slice(0, max).join("·") + " 외 " + (names.length - max) + "명";
  }
  function summaryAttGroups(entries){
    var out = [], map = {};
    (entries || []).forEach(function(a){
      if(!a) return;
      var b = bucketOf(a.s, a.sub);
      if(!b || b === "att") return;
      var label;
      if(b === "field") label = "체험학습";
      else { var sub = singleLine(a.sub || ""); label = sub || (STATUS[b] ? STATUS[b].label : "출결"); }
      var dot = /^(field|abs|late|early)$/.test(b) ? b : "att";
      var key = b + "|" + label;
      if(!map[key]){ map[key] = { label:label, dot:dot, names:[] }; out.push(map[key]); }
      map[key].names.push(nameOf(Number(a.no)));
    });
    return out;
  }
  function summaryDocGroups(entries){
    var order = [], map = {}, total = 0;
    (entries || []).forEach(function(a){
      if(!a) return;
      var b = bucketOf(a.s, a.sub);
      if(b !== "field" && b !== "abs") return;   /* 지각·조퇴 확인서는 기록용 — 서류 미제출에 세지 않아요 */
      var d = (a.docs && typeof a.docs === "object") ? a.docs : {};
      var lacks = [];
      if(b === "field"){
        if(!d.apply) lacks.push("신청서");
        if(!d.report) lacks.push("보고서");
      } else if(!d.paper || !d.proof || d.proof === "none"){
        lacks.push("서류");
      }
      if(!lacks.length) return;
      var nm = nameOf(Number(a.no));
      lacks.forEach(function(lbl){
        total++;
        if(!map[lbl]){ map[lbl] = []; order.push(lbl); }
        if(map[lbl].indexOf(nm) < 0) map[lbl].push(nm);
      });
    });
    return { total:total, groups:order.map(function(lbl){ return { label:lbl, names:map[lbl] }; }) };
  }
  function summaryEventsToday(){
    var out = [], seen = {};
    function addArr(arr){
      if(!Array.isArray(arr)) return;
      arr.forEach(function(e){
        if(!e || typeof e !== "object") return;
        var day = String(e.date || e.iso || e.day || e.start || e.startDate || "").slice(0, 10);
        if(day !== TODAY_ISO) return;
        var title = singleLine(e.title || e.summary || e.t || e.label || "");
        if(!title) return;
        var tm = singleLine(e.time || e.startTime || "");
        if(!tm && typeof e.start === "string"){
          var ms = e.start.match(/^\d{4}-\d{2}-\d{2}[T ](\d{1,2}:\d{2})/);
          if(ms && !e.allDay) tm = ms[1];
        }
        var mm = tm.match(/^(\d{1,2}):(\d{2})/);
        tm = mm ? (pad(Number(mm[1])) + ":" + mm[2]) : "";
        var key = title + "|" + tm;
        if(seen[key]) return; seen[key] = true;
        out.push({ title:title, time:tm });
      });
    }
    addArr(DB.events);
    if(Array.isArray(DB.cal)) addArr(DB.cal);
    else if(DB.cal && typeof DB.cal === "object"){ addArr(DB.cal.events); addArr(DB.cal.items); }
    if(DB.calendar && typeof DB.calendar === "object"){ addArr(DB.calendar.events); addArr(DB.calendar.items); }
    /* 시간이 있는 일정을 먼저(이른 순), 종일·시간 없는 일정은 뒤에 */
    out.sort(function(a, b){
      if(a.time && b.time) return a.time < b.time ? -1 : a.time > b.time ? 1 : 0;
      if(a.time) return -1;
      if(b.time) return 1;
      return 0;
    });
    return out;
  }
  function renderSummary(){
    if(!$("#sumBanner")) return;
    var entries = attEntriesForDate(TODAY_ISO);
    var attEl = $("#sumAttTxt"), docEl = $("#sumDocTxt"), evEl = $("#sumEvTxt");
    if(attEl){
      var groups = summaryAttGroups(entries);
      if(groups.length){
        attEl.innerHTML = groups.map(function(g){
          return '<i class="sum-dot ' + g.dot + '"></i>' + esc(g.label) + ' <b>' + g.names.length + '명</b>(' + esc(sumNames(g.names, 3)) + ')';
        }).join('<span class="sum-sep">,</span>');
      } else {
        var nStu = (DB.students || []).length;
        attEl.innerHTML = nStu ? ('전원 출석 <b>' + nStu + '명</b>') : '오늘 출결 기록 없음';
      }
    }
    if(docEl){
      var dg = summaryDocGroups(entries);
      docEl.innerHTML = dg.total
        ? ('미제출 <b>' + dg.total + '건</b> (' + dg.groups.map(function(g){ return esc(sumNames(g.names, 3)) + ' ' + esc(g.label); }).join(' · ') + ')')
        : '모두 제출 완료';
    }
    if(evEl){
      var evs = summaryEventsToday();
      evEl.innerHTML = evs.length
        ? ('일정 <b>' + evs.length + '건</b> · ' + evs.map(function(e){ return esc(e.title) + (e.time ? ' ' + esc(e.time) : ''); }).join(' · '))
        : '오늘 등록된 일정 없음';
    }
  }

  function renderAtt(){
    var c = attCounts(TODAY_ISO);
    var nums = [["att","출석",c.att],["late","지각",c.late],["early","조퇴",c.early],["abs","결석",c.abs],["field","체험학습",c.field]];
    $("#attNums").innerHTML = nums.map(function(x){
      var cls = x[0] + (x[2] === 0 ? " zero" : "");
      return '<div class="num"><b class="' + cls + '">' + x[2] + '</b><span>' + x[1] + '</span></div>';
    }).join("");
    $("#attTodayLabel").textContent = koDate(TODAY_ISO);

    var today = attEntriesForDate(TODAY_ISO);
    $("#attTodayCount").textContent = today.length + "건";
    $("#attTodayRows").innerHTML = today.length ? today.map(function(a){ return attTodayRowHtml(a, a._srcDate || TODAY_ISO); }).join("")
      : '<li class="att-empty">오늘은 아직 특이 출결이 없어요 · <b>＋ 출결 기록</b>으로 남겨 보세요</li>';

    var y = NOW_D.getFullYear(), m = NOW_D.getMonth();
    var mt = monthTotals(y, m);
    var total = mt.att + mt.late + mt.early + mt.abs + mt.field;
    $("#attMonthLabel").textContent = (m + 1) + "월";
    $("#attRate").textContent = "출석률 " + (total ? pct(presentOf(mt), total).toFixed(1) : "—") + "%";
    $("#attMonthStats").innerHTML = [["late","지각",mt.late],["early","조퇴",mt.early],["abs","결석",mt.abs],["field","체험학습",mt.field]].map(function(r){
      return '<div class="mstat ' + r[0] + '"><b>' + r[2] + '</b><span>' + r[1] + '</span></div>';
    }).join("");
    renderSummary();
  }

  /* ---------------- 출결 전체 내역 시트 ---------------- */
  function allAttendanceEff(){
    var out = [], keys = {};
    Object.keys(DB.days || {}).forEach(function(k){ keys[k] = 1; });
    Object.keys(DB.days || {}).forEach(function(k){
      ((DB.days[k] && DB.days[k].attendance) || []).forEach(function(a){
        var sp = attSpanOf(a);
        if(!sp) return;
        var d = parseISO(sp.start), e = parseISO(sp.end);
        for(var i = 0; i < 62 && d.getTime() <= e.getTime(); i++){ keys[iso(d)] = 1; d.setDate(d.getDate() + 1); }
      });
    });
    Object.keys(keys).sort().reverse().forEach(function(k){
      attEntriesForDate(k).forEach(function(a){
        out.push(Object.assign({}, a, { _date: k, _srcDate: a._srcDate || k, _span: !!a._isSpan }));
      });
    });
    return out;
  }
  function renderAttAll(){
    var rows = allAttendanceEff();
    var host = $("#attAllList");
    if(!rows.length){ host.innerHTML = '<li class="attall-empty">아직 기록된 출결이 없어요</li>'; return; }
    host.innerHTML = rows.map(function(a){
      var no = Number(a.no), b = bucketOf(a.s, a.sub), src = a._srcDate || a._date;
      var acts = "";
      if(b === "field") acts += '<button class="hitok-btn" type="button" data-hitok="' + esc(src) + '|' + no + '">📋 승인문구</button>';
      if(b === "field") acts += attDocChipsHtml(a, src, no);
      if(isEventGuide(a)) acts += '<button class="hitok-btn ev" type="button" data-evopen="' + esc(src) + '|' + no + '">' + eventBtnLabel(a) + '</button>';
      if(isInfectGuide(a)) acts += '<button class="hitok-btn inf" type="button" data-infopen="' + esc(src) + '|' + no + '">' + infectBtnLabel() + '</button>';
      if(bucketOf(a.s, a.sub) !== "field" && !isEventGuide(a) && !isInfectGuide(a)){
        var done = docDone(a);
        acts += '<button class="doc-pill' + (done ? " ok" : "") + '" type="button" data-doctog="' + esc(src) + '|' + no + '|' + esc(a._date) + '">' + (done ? "✓ " + docWord(a) + " 제출" : "📎 " + docWord(a) + " 미제출") + '</button>';
      }
      /* 2026-12-28 r2 — 수정·삭제는 윗줄 오른쪽, 하단 줄에는 서류·문구 버튼만 */
      var topActs = "";
      if(!a._span){
        topActs += '<button class="arow-act" type="button" data-attedit="' + esc(src) + '|' + no + '" title="출결 기록 수정" aria-label="출결 기록 수정">수정</button>';
        topActs += '<button class="arow-act" type="button" data-attdel="' + esc(src) + '|' + no + '" title="출결 기록 삭제" aria-label="출결 기록 삭제">삭제</button>';
      }
      return '<li class="arow">' +
        '<div class="arow-top"><span class="att-badge ' + b + '">' + attBadgeChar(a) + '</span>' +
          '<div class="row-main"><div class="row-l1"><b>' + esc(no + "번 " + nameOf(no)) + '</b><span class="arow-date">' + esc(mdLabel(a._date)) + (a._span ? " ↔" : "") + '</span><span class="row-kind">' + esc(attKindText(a)) + '</span></div></div>' +
          (topActs ? '<div class="arow-acts">' + topActs + '</div>' : '') + '</div>' +
        '<div class="row-l2 arow-l2">' + esc(attTodayLine2(a, src)) + '</div>' +
        (acts ? '<div class="arow-b">' + acts + '</div>' : '') +
      '</li>';
    }).join("");
  }

  /* ---------------- 문구 복사 (승인문구 · 경조사) ---------------- */
  function copyFieldHiTalk(isoKey, no){
    var raw = attMap(String(isoKey)).get(Number(no));
    if(!raw || bucketOf(raw.s, raw.sub) !== "field"){ toast("체험학습 기록을 찾지 못했어요."); return; }
    copyTextWithToast(fieldHiTalkText(raw, String(isoKey), Number(no)), "승인 문구를 복사했어요", "복사하지 못했어요 · 문구를 길게 눌러 복사해 주세요");
  }
  function copyEventMsg(isoKey, no, kind){
    var raw = attMap(String(isoKey)).get(Number(no));
    if(!raw || !isEventGuide(raw)){ toast("경조사 기록을 찾지 못했어요."); return; }
    copyTextWithToast(eventHiTalkText(raw, String(isoKey), Number(no), kind), "경조사 안내 문구를 복사했어요", "복사하지 못했어요 · 문구를 길게 눌러 복사해 주세요");
  }
  function latestInfectRec(){
    var keys = Object.keys(DB.days || {}).sort().reverse();
    for(var i = 0; i < keys.length; i++){
      var arr = (DB.days[keys[i]] && DB.days[keys[i]].attendance) || [];
      for(var j = 0; j < arr.length; j++){
        if(arr[j] && isInfectGuide(arr[j])) return { iso: keys[i], no: Number(arr[j].no), rec: arr[j] };
      }
    }
    return null;
  }
  function copyInfectMsg(isoKey, no){
    var raw = attMap(String(isoKey)).get(Number(no));
    if(!raw || !isInfectGuide(raw)){ toast("법정감염병 기록을 찾지 못했어요."); return; }
    copyTextWithToast(infectHiTalkText(raw, String(isoKey), Number(no)), "법정감염병 안내 문구를 복사했어요", "복사하지 못했어요 · 문구를 길게 눌러 복사해 주세요");
  }
  var msgModalMode = "", fieldMsgItems = [], eventMsgItems = [], eventMsgKind = "bereavement";
  function openFieldMsgSheet(items){
    fieldMsgItems = (items || []).filter(function(it){ return it && it.iso && it.no != null; });
    if(!fieldMsgItems.length) return;
    msgModalMode = "field";
    $("#fmTitle").textContent = "📋 하이톡 승인 문구";
    var html = fieldMsgItems.map(function(it){
      var raw = attMap(String(it.iso)).get(Number(it.no));
      if(!raw || bucketOf(raw.s, raw.sub) !== "field") return "";
      var txt = fieldHiTalkText(raw, String(it.iso), Number(it.no));
      var sp = fieldSpanIsoOf(raw, it.iso);
      var per = mdLabel(sp.start || it.iso) + (sp.end && sp.end !== sp.start ? "~" + mdLabel(sp.end) : "") + " · " + fieldDayLabel(fieldDaysOfRec(raw)) + "일간";
      return '<div class="fm-card"><div class="fm-top"><b>' + esc(it.no + "번 " + nameOf(it.no)) + '</b><span>' + esc(per) + '</span></div>' +
        '<pre class="fm-pre">' + esc(txt) + '</pre>' +
        '<button class="btn-mini fm-copy" type="button" data-hitok="' + esc(it.iso) + '|' + it.no + '">📋 하이톡 문구 복사</button></div>';
    }).join("");
    $("#fmBody").innerHTML = html || '<div class="pick-empty">체험학습 기록을 찾지 못했어요.</div>';
    $("#fmSub").textContent = fieldMsgItems.length > 1 ? (fieldMsgItems.length + "명 · 학생마다 복사 버튼을 눌러 주세요") : "복사해서 하이톡으로 보내면 돼요";
    openSheet("fmSheet");
  }
  function renderEventMsgSheet(){
    var kind = eventMsgKind === "marriage" ? "marriage" : "bereavement";
    $("#fmTitle").textContent = kind === "marriage" ? "📋 경조사(결혼) 안내 문구" : "📋 경조사(가족상) 안내 문구";
    var toggle = '<div class="fm-kind" role="group" aria-label="안내 문구 종류">' +
      '<button type="button" data-evkind="bereavement" class="' + (kind === "bereavement" ? "on" : "") + '" aria-pressed="' + (kind === "bereavement") + '">가족상</button>' +
      '<button type="button" data-evkind="marriage" class="' + (kind === "marriage" ? "on" : "") + '" aria-pressed="' + (kind === "marriage") + '">결혼</button></div>';
    var html = eventMsgItems.map(function(it){
      var raw = attMap(String(it.iso)).get(Number(it.no));
      if(!raw || !isEventGuide(raw)) return "";
      var txt = eventHiTalkText(raw, String(it.iso), Number(it.no), kind);
      var sp = eventRunSpan(raw, String(it.iso), Number(it.no));
      var per = mdLabel(sp.start) + (sp.end !== sp.start ? "~" + mdLabel(sp.end) : "") + " · " + sp.days + "일간";
      return '<div class="fm-card"><div class="fm-top"><b>' + esc(it.no + "번 " + nameOf(it.no)) + '</b><span>' + esc(per) + '</span></div>' +
        '<pre class="fm-pre">' + esc(txt) + '</pre>' +
        '<button class="btn-mini fm-copy" type="button" data-evmsg="' + esc(it.iso) + '|' + it.no + '|' + kind + '">📋 안내 문구 복사</button></div>';
    }).join("");
    $("#fmBody").innerHTML = toggle + (html || '<div class="pick-empty">경조사 기록을 찾지 못했어요.</div>');
    $("#fmSub").textContent = eventMsgItems.length > 1 ? (eventMsgItems.length + "명 · 학생마다 복사 버튼을 눌러 주세요") : "복사해서 학부모님께 보내면 돼요";
  }
  function openEventMsgSheet(items, kindOverride){
    eventMsgItems = (items || []).filter(function(it){ return it && it.iso && it.no != null; });
    if(!eventMsgItems.length) return;
    var first = attMap(String(eventMsgItems[0].iso)).get(Number(eventMsgItems[0].no));
    if(!first || !isEventGuide(first)) return;
    msgModalMode = "event";
    eventMsgKind = (kindOverride === "marriage" || kindOverride === "bereavement") ? kindOverride : (eventGuideKind(first) || "bereavement");
    renderEventMsgSheet();
    openSheet("fmSheet");
  }
  /* v1.1.0 r5 — 🏥 법정감염병 출석인정결석 안내 문구 시트 */
  var infectMsgItems = [];
  function openInfectMsgSheet(items){
    infectMsgItems = (items || []).filter(function(it){ return it && it.iso && it.no != null; });
    if(!infectMsgItems.length) return;
    msgModalMode = "infect";
    renderInfectMsgSheet();
    openSheet("fmSheet");
  }
  function renderInfectMsgSheet(){
    $("#fmTitle").textContent = "🏥 법정감염병 출석인정결석 안내 문구";
    var html = infectMsgItems.map(function(it){
      var raw = attMap(String(it.iso)).get(Number(it.no));
      if(!raw || !isInfectGuide(raw)) return "";
      var txt = infectHiTalkText(raw, String(it.iso), Number(it.no));
      var sp = infectRunSpan(raw, String(it.iso), Number(it.no));
      var per = infectCardPeriod(sp);
      return '<div class="fm-card"><div class="fm-top"><b>' + esc(it.no + "번 " + nameOf(it.no)) + '</b><span>' + esc(per) + '</span></div>' +
        '<pre class="fm-pre" data-infpre="' + esc(it.iso) + '|' + it.no + '">' + esc(txt) + '</pre>' +
        '<button class="btn-mini fm-copy" type="button" data-infmsg="' + esc(it.iso) + '|' + it.no + '">📋 안내 문구 복사</button></div>';
    }).join("");
    $("#fmBody").innerHTML = html || '<div class="pick-empty">법정감염병 기록을 찾지 못했어요.</div>';
    $("#fmSub").textContent = infectMsgItems.length > 1 ? (infectMsgItems.length + "명 · 학생마다 복사 버튼을 눌러 주세요") : "복사해서 학부모님께 보내면 돼요";
  }
  function latestFieldRec(){
    var keys = Object.keys(DB.days || {}).sort().reverse();
    for(var i = 0; i < keys.length; i++){
      var arr = (DB.days[keys[i]] && DB.days[keys[i]].attendance) || [];
      for(var j = 0; j < arr.length; j++){
        /* r6 — 옛 abs+체험학습·반일체험 기록도 체험학습으로 찾아요 */
        if(arr[j] && bucketOf(arr[j].s, arr[j].sub) === "field") return { iso: keys[i], no: Number(arr[j].no), rec: arr[j] };
      }
    }
    return null;
  }
  function latestEventRec(){
    var keys = Object.keys(DB.days || {}).sort().reverse();
    for(var i = 0; i < keys.length; i++){
      var arr = (DB.days[keys[i]] && DB.days[keys[i]].attendance) || [];
      for(var j = 0; j < arr.length; j++){
        if(arr[j] && isEventGuide(arr[j])) return { iso: keys[i], no: Number(arr[j].no), rec: arr[j] };
      }
    }
    return null;
  }

  /* ============================================================
     출결 기록 위저드
     ============================================================ */
  var wz = { editing:false, origKey:"", origNo:0, origDocs:null, nos:[], date:TODAY_ISO, end:TODAY_ISO, multi:false,
             status:"abs", sub:"", reason:"", reasonCustom:"", time:"", editMode:false,
             fieldKind:"전일체험", fStart:TODAY_ISO, fEnd:TODAY_ISO, fieldDays:1, fieldDest:"" };

  function openWizard(opts){
    opts = opts || {};
    wz.editing = !!opts.editing;
    wz.origKey = ""; wz.origNo = 0; wz.origDocs = null;
    wz.date = opts.date || TODAY_ISO; wz.end = wz.date; wz.multi = false;
    wz.nos = opts.no ? [Number(opts.no)] : [];
    wz.status = "abs"; wz.sub = ""; wz.reason = ""; wz.reasonCustom = ""; wz.time = ""; wz.editMode = false;
    wz.fieldKind = "전일체험"; wz.fStart = TODAY_ISO; wz.fEnd = TODAY_ISO; wz.fieldDest = "";
    if(opts.editing && opts.srcKey && opts.no){
      var rec = attMap(opts.srcKey).get(Number(opts.no));
      if(rec){
        wz.origKey = opts.srcKey; wz.origNo = Number(opts.no); wz.origDocs = rec.docs ? clone(rec.docs) : null;
        wz.date = opts.srcKey; wz.end = opts.srcKey;
        wz.status = rec.s === "absent" ? "abs" : rec.s;
        wz.sub = normSubName(rec.sub || "");   /* v1.1.0 r5 — 옛 병결·인정도 새 구분(질병·법정전염병)으로 불러와요 */
        /* r4 — 고칠 때도 사유 칩에 있으면 칩으로, 없으면 직접 입력칸에 그대로 보여요 */
        if(wz.status === "field") wz.sub = "";
        var recReason = rec.reason || "";
        var inChips = !!recReason && wzReasonChips().indexOf(recReason) >= 0;
        wz.reason = inChips ? recReason : "";
        wz.reasonCustom = (recReason && !inChips) ? recReason : "";
        if(rec.time) wz.time = rec.time;
        /* r4 — 기존 여러 날(기간) 기록을 고칠 때도 날짜 범위를 그대로 불러와요 */
        var pp0 = attPeriodOf(rec);
        if(pp0 && pp0.end > pp0.start){ wz.multi = true; wz.date = pp0.start; wz.end = pp0.end; }
        if(wz.status === "field"){
          var pr = parseFieldRecord(rec);
          wz.fieldKind = rec.fieldKind || (pr && pr.kind) || "전일체험";
          var sp = fieldSpanIsoOf(rec, opts.srcKey);
          wz.fStart = sp.start || opts.srcKey; wz.fEnd = sp.end || wz.fStart;
          wz.fieldDays = fieldDaysOfRec(rec); wz.fieldDest = fieldDestOf(rec);
          wz.sub = "";
        }
      }
    }
    $("#wzTitle").textContent = wz.editing ? "✏️ 출결 기록 수정" : "＋ 출결 기록";
    $("#wzSave").textContent = wz.editing ? "고치기" : "기록하기";
    renderWizard();
    openSheet("wzSheet");
  }
  function wzDates(){
    if(wz.status === "field") return [wz.fStart];
    if(wz.multi && wz.end && wz.end >= wz.date) return weekdaysBetween(wz.date, wz.end);
    return [wz.date];
  }
  function renderWzStudents(){
    var host = $("#wzStudents");
    var html = wz.nos.map(function(no){
      return '<span class="wz-stu">' + esc(no + " " + nameOf(no)) + (wz.editing ? "" : ' <button type="button" data-wzdel="' + no + '" aria-label="빼기">✕</button>') + '</span>';
    }).join("");
    if(!wz.editing) html += '<button class="wz-addstu" id="wzAddStu" type="button">＋ ' + (wz.nos.length ? "학생 더 고르기" : "학생 고르기") + '</button>';
    host.innerHTML = html;
  }
  function wzReasonChips(){
    if(wz.sub === "경조사" && wz.status === "abs") return freqReasons("abs_event");
    if(wz.status === "abs" && wz.sub === "질병") return freqReasons("abs");
    /* v1.1.0 r5 — 결석 › 법정전염병은 병명 프리셋(독감·코로나19·수두·전염성 눈병) · 직접 입력 */
    if(wz.status === "abs" && isLegalInfectSub(wz.sub)) return ["독감", "코로나19", "수두", "전염성 눈병"];
    if(wz.status === "late") return freqReasons("late");
    if(wz.status === "early") return freqReasons("early");
    return [];
  }
  /* r4 — 사유 칩을 ⚙️ 편집(추가·삭제)할 수 있는 구분인지 */
  function wzReasonEditable(){
    if(wz.status === "abs") return wz.sub === "경조사" || wz.sub === "질병";
    return wz.status === "late" || wz.status === "early";
  }
  function renderWizard(){
    renderWzStudents();
    $$("#wzStatus button").forEach(function(b){ b.classList.toggle("on", b.dataset.s === wz.status); });
    var isField = wz.status === "field";
    $("#wzSubSec").hidden = isField;
    $("#wzFieldSec").hidden = !isField;
    $("#wzTimeSec").hidden = !(wz.status === "late" || wz.status === "early");
    $("#wzDateSec").hidden = isField;
    $("#wzTimeLbl").textContent = wz.status === "late" ? "등교 시각 (선택)" : "하교 시각 (선택)";
    if(!isField){
      /* 세부 구분 칩 */
      var subs = SUBS[wz.status] || [];
      $("#wzSubChips").innerHTML = subs.map(function(s){
        return '<button class="wz-chip' + (wz.sub === s ? " on" : "") + '" type="button" data-wzsub="' + esc(s) + '">' + esc(s) + '</button>';
      }).join("");
      var rch = wzReasonChips();
      var reditable = wzReasonEditable();
      if(wz.editMode && !reditable) wz.editMode = false;
      $("#wzReasonChips").innerHTML = rch.map(function(r){
        if(reditable && wz.editMode){
          return '<span class="wz-chip wz-rchip' + (wz.reason === r ? " on" : "") + '" role="button" tabindex="0" data-wzreason="' + esc(r) + '" aria-pressed="' + (wz.reason === r) + '">' + esc(r) +
            '<button class="wz-rdel" type="button" data-wzrdel="' + esc(r) + '" aria-label="' + esc(r) + ' 사유 지우기">×</button></span>';
        }
        return '<button class="wz-chip' + (wz.reason === r ? " on" : "") + '" type="button" data-wzreason="' + esc(r) + '">' + esc(r) + '</button>';
      }).join("");
      $("#wzReasonChips").hidden = !rch.length;
      var editBtn = $("#wzReasonEdit");
      if(editBtn){
        editBtn.hidden = !reditable;
        editBtn.classList.toggle("on", !!wz.editMode);
        editBtn.setAttribute("aria-pressed", wz.editMode ? "true" : "false");
        editBtn.textContent = wz.editMode ? "⚙️ 편집 중" : "⚙️ 편집";
      }
      var addRow = $("#wzAddRow");
      if(addRow) addRow.hidden = !(reditable && wz.editMode);
      $("#wzReasonCustom").placeholder = (wz.sub === "경조사" && wz.status === "abs") ? "사유 직접 입력 (예: 조부모상)" : (wz.status === "abs" && isLegalInfectSub(wz.sub)) ? "병명 직접 입력 (예: 독감)" : "사유 직접 입력 (선택)";
      if(document.activeElement !== $("#wzReasonCustom")) $("#wzReasonCustom").value = wz.reasonCustom || "";
      if(document.activeElement !== $("#wzTime")) $("#wzTime").value = wz.time || "";
      if(document.activeElement !== $("#wzDate")) $("#wzDate").value = wz.date;
      if(document.activeElement !== $("#wzEnd")) $("#wzEnd").value = wz.end;
      $("#wzMultiWrap").hidden = false;
      $("#wzMulti").checked = !!wz.multi;
      $("#wzEndWrap").hidden = !wz.multi;
      var dates = wzDates();
      $("#wzDatesTxt").textContent = wz.multi ? ("수업일 " + dates.length + "일 · " + (dates.length ? (mdLabel(dates[0]) + (dates.length > 1 ? "~" + mdLabel(dates[dates.length - 1]) : "")) : "고를 수 있는 수업일이 없어요")) : "";
    } else {
      $$("#wzFieldKind button").forEach(function(b){ b.classList.toggle("on", b.dataset.fk === wz.fieldKind); });
      if(document.activeElement !== $("#wzFStart")) $("#wzFStart").value = wz.fStart;
      if(document.activeElement !== $("#wzFEnd")) $("#wzFEnd").value = wz.fEnd;
      if(document.activeElement !== $("#wzFDest")) $("#wzFDest").value = wz.fieldDest || "";
      var days = wz.fieldKind === "반일체험" ? 0.5 : Math.max(1, weekdaysBetween(wz.fStart, wz.fEnd >= wz.fStart ? wz.fEnd : wz.fStart).length);
      wz.fieldDays = days;
      $("#wzFDays").textContent = "📅 " + (wz.fStart === wz.fEnd ? mdLabel(wz.fStart) : (mdLabel(wz.fStart) + "~" + mdLabel(wz.fEnd >= wz.fStart ? wz.fEnd : wz.fStart))) + " · " + fieldDayLabel(days) + "일간";
    }
  }
  function wzRegister(){
    if(!wz.nos.length){ toast("학생을 먼저 골라 주세요."); return; }
    if(wz.status === "field"){
      var fS = wz.fStart || TODAY_ISO, fE = wz.fEnd || fS;
      if(fE < fS) fE = fS;
      var days = wz.fieldKind === "반일체험" ? 0.5 : Math.max(1, weekdaysBetween(fS, fE).length);
      var extra = { fieldKind: wz.fieldKind, fieldStart: wzFmtShort(fS), fieldEnd: wzFmtShort(fE), fieldDays: days, fieldDest: String(wz.fieldDest || "").trim() };
      if(wz.editing){ removeAttRaw(wz.origKey, wz.origNo); }
      wz.nos.forEach(function(no){
        var prevField = 0;
        try{ prevField = calcFieldAccDays(no, fS, fS); }catch(e){ prevField = 0; }
        var acc = Math.round((prevField + days) * 10) / 10;
        var sSub = extra.fieldKind + " · " + extra.fieldStart + "~" + extra.fieldEnd + " (" + days + "일간 · 누적 " + fieldDayLabel(acc) + "일)" + (extra.fieldDest ? " · " + extra.fieldDest : "");
        setAttendance(fS, no, "field", sSub, "", extra, true, "");
        setAttDocs(fS, no, (wz.editing && wz.origDocs) ? wz.origDocs : { apply:false, report:false });
      });
      save();
      closeSheet("wzSheet");
      renderAtt();
      toast(wz.nos.length + "명 · 체험학습 기록했어요.");
      openFieldMsgSheet(wz.nos.map(function(no){ return { no:no, iso:fS }; }));
      return;
    }
    if(!wz.sub){ toast("세부 구분을 골라 주세요."); return; }
    var reason = String(wz.reasonCustom || "").trim() || wz.reason || "";
    var dates = wzDates();
    if(!dates.length){ toast("주말·공휴일뿐인 기간이라 등록할 수업일이 없어요."); return; }
    /* r4 — 여러 날(기간)은 기간 첫 수업일에 한 건(start~end·days)만 저장하고 날짜마다 펼쳐요.
       수정할 때는 원래 날짜·기간에 남은 기록을 먼저 정리해 중복을 막아요 */
    var isPeriod = wz.multi && dates.length > 1;
    var period = isPeriod ? { start: dates[0], end: dates[dates.length - 1], days: dates.slice() } : null;
    var writeKeys = isPeriod ? [dates[0]] : dates;
    var keepExcl = null;
    if(wz.editing){
      var oldRec = attMap(wz.origKey).get(wz.origNo);
      if(oldRec && Array.isArray(oldRec.excludedDates) && oldRec.excludedDates.length) keepExcl = oldRec.excludedDates.slice();
      var kill = {}; kill[wz.origKey] = 1;
      dates.forEach(function(k){ kill[k] = 1; });
      if(oldRec){
        var op = attPeriodOf(oldRec);
        if(op){ (op.days || weekdaysBetween(op.start, op.end)).forEach(function(k){ kill[k] = 1; }); }
      }
      Object.keys(kill).forEach(function(k){ removeAttRaw(k, wz.origNo); });
    } else if(isPeriod){
      dates.slice(1).forEach(function(k){ wz.nos.forEach(function(no){ removeAttRaw(k, no); }); });
    }
    var time = (wz.status === "late" || wz.status === "early") ? String(wz.time || "") : "";
    writeKeys.forEach(function(key){
      wz.nos.forEach(function(no){
        setAttendance(key, no, wz.status, wz.sub, reason, null, true, time);
        if(wz.editing && wz.origDocs) setAttDocs(key, no, wz.origDocs);
        else if(wz.status === "abs") setAttDocs(key, no, { paper:false, proof:"none" });
        setAttPeriod(key, no, period, period ? keepExcl : null);
      });
    });
    save();
    closeSheet("wzSheet");
    renderAtt();
    var lbl = STATUS[wz.status].label + (wz.sub ? "(" + wz.sub + ")" : "") + (dates.length > 1 ? " " + dates.length + "일치" : "");
    toast(wz.nos.length + "명 · " + lbl + (wz.editing ? " 로 고쳤어요." : " 기록했어요."));
    if(wz.status === "abs" && wz.sub === "경조사" && eventGuideKind({ reason: reason })){
      openEventMsgSheet(wz.nos.map(function(no){ return { no:no, iso:dates[0] || wz.date }; }), eventGuideKind({ reason: reason }));
    }
    /* v1.1.0 r5 — 결석 › 법정전염병은 저장 직후 법정감염병 안내 문구 시트를 띄워요 */
    if(wz.status === "abs" && isLegalInfectSub(wz.sub) && isInfectReason(reason)){
      openInfectMsgSheet(wz.nos.map(function(no){ return { no:no, iso:dates[0] || wz.date }; }));
    }
  }
  function removeAttRaw(key, no){
    var rec = dayOf(key); if(!rec) return;
    rec.attendance = (rec.attendance || []).filter(function(a){ return Number(a.no) !== Number(no); });
  }
  function toggleDoc(srcKey, no, field){
    var raw = attMap(srcKey).get(Number(no));
    if(!raw){ toast("기록을 찾지 못했어요"); return; }
    var b = bucketOf(raw.s, raw.sub);
    var what = "";
    if(b === "field"){
      /* 체험학습 — 신청서(apply) · 보고서(report) 를 따로 켜고 꺼요 (학급일지와 같은 docs 구조) */
      raw.docs = Object.assign({}, raw.docs || {});
      if(field === "apply" || field === "report"){
        raw.docs[field] = !raw.docs[field];
        what = (field === "apply" ? "신청서" : "보고서") + (raw.docs[field] ? " 제출로 표시했어요" : "를 미제출로 바꿨어요");
      } else {
        var done = !!(raw.docs.apply && raw.docs.report);
        raw.docs = done ? { apply:false, report:false } : { apply:true, report:true };
        what = done ? "신청서·보고서를 미제출로 바꿨어요" : "신청서·보고서 제출로 표시했어요";
      }
    } else if(b === "abs"){
      var ok = !!(raw.docs && raw.docs.paper && raw.docs.proof && raw.docs.proof !== "none");
      raw.docs = ok ? { paper:false, proof:"none" } : { paper:true, proof:"done" };
      what = isDocMissing(raw) ? (docWord(raw) + "를 미제출로 바꿨어요") : (docWord(raw) + " 제출로 표시했어요");
    } else if(b === "late" || b === "early"){
      raw.docs = { paper: !(raw.docs && raw.docs.paper) };
      what = raw.docs.paper ? (docWord(raw) + " 제출로 표시했어요") : (docWord(raw) + "를 미제출로 바꿨어요");
    } else {
      raw.docs = { paper: !(raw.docs && raw.docs.paper) };
      what = raw.docs.paper ? (docWord(raw) + " 제출로 표시했어요") : (docWord(raw) + "를 미제출로 바꿨어요");
    }
    save();
    renderAtt();
    if(!$("#attAllSheet").hidden) renderAttAll();
    toast(what || (isDocMissing(raw) ? (docWord(raw) + "를 미제출로 바꿨어요") : (docWord(raw) + " 제출로 표시했어요")));
  }

  /* ============================================================
     2. 💬 상담 화면
     ============================================================ */
  var CN_KEYS = ["fact", "voice", "guide", "plan"];
  var CN_LABELS = {
    student: { names:["경위","학생 의견","지도 내용","추후 계획"], ph:["언제 · 무슨 일이 있었는지","학생이 한 말 · 생각","어떻게 지도했는지","다음에 확인할 일"] },
    parent: { names:["경위","학부모 의견","합의 및 지도 사항","추후 계획"], ph:["언제 · 무슨 일이 있었는지","학부모님이 하신 말씀","함께 정한 것 · 지도 방향","다음에 확인할 일"] }
  };
  /* v1.1.0 — 상담 4칸 자주 쓰는 상용구 칩 (학급일지와 같은 문구 · 원탭 이어 붙이기)
     v1.1.0 r2 — ⚙️ 빠른체크 편집 팝업: DB.settings.counselChips 에 저장해 학급일지 r27 과 드라이브로 동기화 */
  var CN_SNIP_PRESETS = [
    ["수업 중 친구와 다툰 일이 있었음", "등교 시간이 늦어짐", "쉬는 시간에 다툼이 있었음", "수업 태도에 변화가 보임"],
    ["가정에서도 변화를 지켜보겠다고 하심", "학생이 속상했던 마음을 이야기함", "스스로 해결해 보고 싶다고 함", "가정 내 지도에 협조하기로 함"],
    ["학생과 개별 면담 진행", "가정 내 지도 협조 요청", "학부모님과 지속 소통하기로 함", "또래 갈등 해결 방법을 함께 연습함"],
    ["추후 경과 관찰 예정", "다음 주 다시 확인 예정", "2주 후 재상담 예정", "지속적으로 관찰하며 지원 예정"]
  ];
  var CN_SNIP_KEYS = ["fact", "voice", "guide", "plan"];
  var CN_SNIP_LABELS = ["경위", "의견", "지도", "추후"];
  function cnSnipList(k){
    var st = (DB.settings && DB.settings.counselChips) || {};
    var key = CN_SNIP_KEYS[k];
    if(key && Array.isArray(st[key])) return st[key].slice();
    return (CN_SNIP_PRESETS[k] || []).slice();
  }
  function cnSnipSave(k, list){
    if(!DB.settings) DB.settings = {};
    if(!DB.settings.counselChips || typeof DB.settings.counselChips !== "object" || Array.isArray(DB.settings.counselChips)) DB.settings.counselChips = {};
    DB.settings.counselChips[CN_SNIP_KEYS[k]] = (list || []).slice();
    save();
    cnSnipsPaint();
  }
  function cnSnipsPaint(){
    var quad = $("#cnQuad"); if(!quad) return;
    $$("#cnQuad .snips").forEach(function(host){
      var k = Number(host.getAttribute("data-snip"));
      host.innerHTML = cnSnipList(k).map(function(t){
        return '<button type="button" class="snip" data-cnsnip="' + k + '" data-text="' + esc(t) + '" title="눌러서 이어 붙이기">＋ ' + esc(t) + '</button>';
      }).join("");
    });
  }
  /* v1.1.0 r2 — ⚙️ 상담 빠른체크 편집 팝업 (4칸 문구 한꺼번에 보기 · 추가 · 삭제 · 기본값 복원) */
  function cnChipEditPaint(){
    var body = $("#cnChipBody"); if(!body) return;
    body.innerHTML = CN_SNIP_KEYS.map(function(_, k){
      var list = cnSnipList(k);
      var rows = list.length ? list.map(function(t, i){
        return '<div class="cnchip-row"><span class="t">' + esc(t) + '</span>' +
          '<button type="button" class="x" data-cnchipdel="' + k + '|' + i + '" aria-label="' + esc(t) + ' 삭제" title="삭제">✕</button></div>';
      }).join("") : '<p class="cnchip-empty">문구가 없어요 · 아래에서 추가해 주세요</p>';
      return '<section class="cnchip-sec">' +
        '<div class="cnchip-sec-head"><b>' + CN_SNIP_LABELS[k] + '</b><span class="n">' + list.length + '개</span></div>' +
        '<div class="cnchip-list">' + rows + '</div>' +
        '<div class="cnchip-add"><input type="text" id="cnChipIn' + k + '" data-cnchipin="' + k + '" maxlength="60" placeholder="' + CN_SNIP_LABELS[k] + '에 넣을 새 문구" aria-label="' + CN_SNIP_LABELS[k] + ' 새 문구">' +
        '<button type="button" data-cnchipadd="' + k + '">＋ 추가</button></div>' +
      '</section>';
    }).join("");
  }
  function cnChipEditOpen(){
    cnChipEditPaint();
    openSheet("cnChipSheet");
  }
  function cnChipAdd(k){
    var inp = $("#cnChipIn" + k); if(!inp) return;
    var v = String(inp.value || "").replace(/\s+/g, " ").trim();
    if(!v){ inp.focus(); return; }
    var list = cnSnipList(k);
    if(list.indexOf(v) >= 0){ toast("‘" + v + "’ 는 이미 있어요"); inp.value = ""; inp.focus(); return; }
    list.push(v);
    cnSnipSave(k, list);
    cnChipEditPaint();
    var ni = $("#cnChipIn" + k); if(ni) ni.focus();
    toast(CN_SNIP_LABELS[k] + " 빠른체크에 ‘" + v + "’ 를 더했어요");
  }
  function cnChipDel(k, i){
    var list = cnSnipList(k);
    if(i < 0 || i >= list.length) return;
    var name = list[i];
    list.splice(i, 1);
    cnSnipSave(k, list);
    cnChipEditPaint();
    toast("‘" + name + "’ 를 빠른체크에서 지웠어요");
  }
  function cnChipRestoreDefaults(){
    var d = {};
    CN_SNIP_KEYS.forEach(function(key, k){ d[key] = CN_SNIP_PRESETS[k].slice(); });
    if(!DB.settings) DB.settings = {};
    DB.settings.counselChips = d;
    save();
    cnSnipsPaint();
    cnChipEditPaint();
    toast("빠른체크를 기본 문구로 되돌렸어요");
  }
  function cnAppendSnip(k, text){
    var quad = $("#cnQuad"); if(!quad) return;
    var ta = quad.querySelector('textarea[data-k="' + k + '"]');
    if(!ta) return;
    var t = String(text || "").trim(); if(!t) return;
    var cur = String(ta.value || "");
    if(cur.indexOf(t) >= 0){ toast("이미 붙어 있어요"); try{ ta.focus(); }catch(e){} return; }
    var lead = cur.replace(/\s+$/, "");
    var next = lead ? (lead + " " + t) : t;
    ta.value = next;
    growTA(ta);
    try{ ta.focus(); ta.setSelectionRange(next.length, next.length); }catch(e){}
    try{ ta.dispatchEvent(new Event("input", { bubbles:true })); }catch(e){}
  }
  var CN_MAIN_TOPICS = ["교우관계","학습","생활습관","정서·마음","가정·돌봄"];
  var CN_TOPICS = ["교우관계","학습","생활습관","정서·마음","가정·돌봄","건강·출결","진로·진학","학교폭력·사안","기타"];
  var cn = { no:null, target:"parent", method:"전화", topic:"교우관계", editId:null };

  function targetOfCounsel(r){ if(r && (r.target === "student" || r.target === "parent")) return r.target; return /학부모|보호자|어머니|아버지|출결 연락/.test((r && r.type) || "") ? "parent" : "student"; }
  function counselMethodOfCn(r){
    if(!r) return "전화";
    if(r.method) return String(r.method);
    var t = String(r.type || "");
    if(/전화|통화/.test(t)) return "전화";
    if(/메시지|문자|카톡/.test(t)) return "메시지";
    if(/면담/.test(t)) return "면담";
    return t || "면담";
  }
  function methodIcon(m){ return m === "전화" ? "📞" : m === "메시지" ? "💬" : m === "면담" ? "🤝" : "📌"; }
  function isFollow(r){ return !!(r && r.followup); }
  function counselPartsVal(r){
    var o = { fact:"", voice:"", guide:"", plan:"" };
    if(r && r.parts && typeof r.parts === "object"){
      CN_KEYS.forEach(function(k){ if(r.parts[k] != null) o[k] = String(r.parts[k]); });
      if(!o.plan && r.next) o.plan = String(r.next);
      if(!o.fact && !o.voice && !o.guide && !o.plan && r.body) o.fact = String(r.body);
      return o;
    }
    if(r){ o.fact = String(r.body || ""); o.plan = String(r.next || ""); }
    return o;
  }
  function counselISO(r){
    var raw = String((r && (r.dateISO || r.ymd)) || "").slice(0, 10);
    if(/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    var m = /^(\d{1,2})\/(\d{1,2})$/.exec(String((r && r.date) || "").trim());
    if(!m) return "";
    var mo = Number(m[1]), da = Number(m[2]);
    if(mo < 1 || mo > 12 || da < 1 || da > 31) return "";
    var y = NOW_D.getFullYear();
    var cand = new Date(y, mo - 1, da);
    if(cand.getTime() - NOW_D.getTime() > 1000 * 60 * 60 * 24 * 150) cand = new Date(y - 1, mo - 1, da);
    return iso(cand);
  }
  function counselSorted(){
    return (DB.counsel || []).slice().sort(function(a, b){
      var fa = isFollow(a) ? 1 : 0, fb = isFollow(b) ? 1 : 0;
      if(fa !== fb) return fb - fa;
      var ka = counselISO(a) || "", kb = counselISO(b) || "";
      if(ka !== kb) return ka < kb ? 1 : -1;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });
  }
  function growTA(ta){
    if(!ta) return;
    ta.style.height = "auto";
    var h = Math.max(56, Math.min(180, ta.scrollHeight + 2));
    ta.style.height = h + "px";
  }
  function growAllQuads(){ $$("#cnQuad textarea").forEach(growTA); }
  function applyCnLabels(){
    var L = CN_LABELS[cn.target] || CN_LABELS.student;
    $$("#cnQuad .fld").forEach(function(f){
      var k = Number(f.querySelector("span").dataset.k);
      f.querySelector("span").textContent = L.names[k];
      f.querySelector("textarea").placeholder = L.ph[k];
    });
  }
  function renderCnTopics(){
    var extra = (cn.topic && CN_MAIN_TOPICS.indexOf(cn.topic) < 0) ? cn.topic : "";
    var html = CN_MAIN_TOPICS.map(function(t){
      return '<button class="tchip' + (cn.topic === t ? " on" : "") + '" type="button" data-topic="' + esc(t) + '">' + esc(t) + '</button>';
    }).join("");
    html += '<button class="topic-more' + (extra ? " on" : "") + '" type="button" data-topic-more="1" aria-label="다른 주제 고르기">' + (extra ? esc(extra) : "＋ 주제") + '</button>';
    $("#cnTopics").innerHTML = html;
  }
  function renderTopicAll(){
    $("#topicAll").innerHTML = CN_TOPICS.map(function(t){
      return '<button class="wz-chip' + (cn.topic === t ? " on" : "") + '" type="button" data-topic-pick="' + esc(t) + '">' + esc(t) + '</button>';
    }).join("");
  }
  function renderCounselPick(){
    var st = cn.no != null ? byNo(cn.no) : null;
    $("#cnPickAv").textContent = st ? st.no : "?";
    $("#cnPickName").textContent = st ? (st.no + ". " + st.name) : "학생을 골라 주세요";
    $("#cnPickSub").textContent = st ? "학생을 누르면 명단에서 바꿀 수 있어요" : (DB.students.length ? "학생을 누르면 명단에서 바꿀 수 있어요" : "명단이 비어 있어요 · 설정에서 동기화하거나 CSV를 넣어 주세요");
  }
  function renderCounselForm(){
    renderCounselPick();
    $$("#cnTargetSeg button").forEach(function(b){ b.classList.toggle("on", b.dataset.target === cn.target); });
    $$("#cnMethodSeg button").forEach(function(b){ b.classList.toggle("on", b.dataset.method === cn.method); });
    renderCnTopics();
    applyCnLabels();
    $("#cnFormTitle").textContent = cn.editId != null ? "상담 수정" : "빠른 상담 등록";
    $("#cnDateBadge").textContent = "오늘 " + mdLabel(TODAY_ISO);
  }
  function recItemHtml(r, extraCls){
    var k = counselISO(r);
    var md = k ? mdLabel(k) : String(r.date || "");
    var dow = k ? DOW[parseISO(k).getDay()] : String(r.dow || "");
    var target = targetOfCounsel(r), method = counselMethodOfCn(r), pin = isFollow(r);
    var tags = '<span class="c-tag ' + (target === "parent" ? "t-parent" : "t-student") + '">' + (target === "parent" ? "👨‍👩‍👧 학부모" : "🧒 학생") + '</span>' +
               '<span class="c-tag t-type">' + methodIcon(method) + ' ' + esc(method) + '</span>' +
               (pin ? '<span class="c-pin-badge">📌 후속</span>' : '');
    var pv = counselPartsVal(r);
    var l2 = singleLine(pv.fact || pv.voice || pv.guide || pv.plan || r.title || r.body || "");
    return '<li' + (extraCls ? ' class="' + extraCls + '"' : '') + '><button class="rec-item' + (pin ? " pin" : "") + '" type="button" data-cn-id="' + esc(String(r.id)) + '">' +
      '<span class="rec-date"><b>' + esc(md) + '</b><span>' + esc(dow) + '</span></span>' +
      '<span class="rec-main"><span class="rec-l1"><b>' + esc(Number(r.no) + "번 " + nameOf(r.no)) + '</b>' + tags + '</span>' +
      '<span class="rec-l2">' + esc(l2) + '</span></span>' +
      '<span class="rec-arrow">›</span></button></li>';
  }
  function renderCounselList(){
    var list = counselSorted();
    $("#cnRecentCount").textContent = list.length + "건";
    $("#cnRecentList").innerHTML = list.length ? list.slice(0, 4).map(function(r){ return recItemHtml(r); }).join("")
      : '<li class="rec-empty">아직 상담 기록이 없어요 · 위에서 첫 상담을 남겨 보세요</li>';
    if(!$("#cnAllSheet").hidden) renderCnAll();
  }
  function renderCnAll(){
    var q = String($("#cnAllSearch").value || "").trim().toLowerCase();
    var list = counselSorted().filter(function(r){
      if(!q) return true;
      var hay = [String(r.no), nameOf(r.no), r.topic || "", r.method || "", r.type || "", counselPartsVal(r).fact, counselPartsVal(r).voice, counselPartsVal(r).guide, counselPartsVal(r).plan, r.body || ""].join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    $("#cnaTitle").textContent = "최근 상담 전체 · " + list.length + "건";
    $("#cnAllList").innerHTML = list.length ? list.map(function(r){ return recItemHtml(r); }).join("") : '<li class="rec-empty">찾는 상담이 없어요</li>';
  }
  var cdOpenId = null;
  function openCnDetail(id){
    var r = (DB.counsel || []).filter(function(x){ return String(x.id) === String(id); })[0];
    if(!r){ toast("상담 기록을 찾지 못했어요"); return; }
    cdOpenId = r.id;
    var k = counselISO(r);
    var dateTxt = k ? (k.slice(0, 4) + "." + k.slice(5, 7) + "." + k.slice(8, 10) + " (" + DOW[parseISO(k).getDay()] + ")") : String(r.date || "");
    var target = targetOfCounsel(r), method = counselMethodOfCn(r), L = CN_LABELS[target], pv = counselPartsVal(r);
    var bits = '<span class="c-tag ' + (target === "parent" ? "t-parent" : "t-student") + '">' + (target === "parent" ? "👨‍👩‍👧 학부모" : "🧒 학생") + '</span>' +
               '<span class="c-tag t-type">' + methodIcon(method) + ' ' + esc(method) + '</span>';
    if(r.topic) bits += '<span class="c-tag t-topic">' + esc(r.topic) + '</span>';
    if(isFollow(r)) bits += '<span class="c-pin-badge">📌 후속 확인</span>';
    var partsHtml = CN_KEYS.map(function(key, i){
      var v = String(pv[key] || "").trim();
      if(!v) return "";
      return '<div class="cd-part"><div class="k">' + esc(L.names[i]) + '</div><div class="v">' + esc(v) + '</div></div>';
    }).join("");
    if(!partsHtml && r.body) partsHtml = '<div class="cd-part"><div class="k">내용</div><div class="v">' + esc(r.body) + '</div></div>';
    $("#cdTitle").textContent = "💬 상담 기록";
    $("#cdBody").innerHTML = '<div class="cd-top"><span class="cd-who">' + esc(Number(r.no) + "번 " + nameOf(r.no)) + '</span><span class="cd-date">' + esc(dateTxt) + '</span></div>' +
      '<div class="cd-top">' + bits + '</div>' + '<div class="cd-parts">' + partsHtml + '</div>';
    openSheet("cnDetailSheet");
  }
  function resetCounselForm(){
    cn.editId = null;
    $$("#cnQuad textarea").forEach(function(ta){ ta.value = ""; growTA(ta); });
    $("#cnFollow").checked = false;
    cn.topic = "교우관계";
    renderCounselForm();
  }
  function cnSetNo(no){
    cn.no = Number(no);
    renderCounselPick();
  }
  function saveCounsel(){
    if(cn.no == null || !byNo(cn.no)){ toast("학생을 먼저 골라 주세요."); return; }
    var pv = { fact:"", voice:"", guide:"", plan:"" };
    $$("#cnQuad textarea").forEach(function(ta){ pv[CN_KEYS[Number(ta.dataset.k)]] = String(ta.value || "").trim(); });
    var filled = CN_KEYS.map(function(k){ return pv[k]; }).filter(Boolean);
    if(!filled.length){ toast("경위·의견·지도·추후 중 한 칸이라도 적어 주세요."); try{ $("#cnQuad textarea").focus(); }catch(e){} return; }
    var body = filled.join("\n");
    var nextVal = pv.plan;
    var dISO = TODAY_ISO, dObj = parseISO(dISO);
    var titleVal = body.split(/[.\n]/)[0].slice(0, 34);
    var followVal = !!$("#cnFollow").checked;
    if(cn.editId != null){
      var rec = (DB.counsel || []).filter(function(r){ return String(r.id) === String(cn.editId); })[0];
      if(rec){
        rec.no = Number(cn.no); rec.target = cn.target; rec.method = cn.method; rec.topic = cn.topic;
        rec.type = cn.method;
        rec.date = mdLabel(dISO); rec.dow = DOW[dObj.getDay()]; rec.dateISO = dISO; rec.ymd = dISO;
        rec.title = titleVal; rec.body = body;
        rec.parts = { fact:pv.fact, voice:pv.voice, guide:pv.guide, plan:pv.plan };
        if(nextVal) rec.next = nextVal; else delete rec.next;
        rec.followup = followVal;
        save();
        toast("상담 기록을 고쳤어요");
      }
    } else {
      var id = Date.now();
      var exists = (DB.counsel || []).some(function(r){ return Number(r.id) === id; });
      if(exists) id = id + 1;
      var nr = { id:id, no:Number(cn.no), target:cn.target, method:cn.method, topic:cn.topic, type:cn.method,
                 date:mdLabel(dISO), dow:DOW[dObj.getDay()], dateISO:dISO, ymd:dISO, title:titleVal, body:body,
                 parts:{ fact:pv.fact, voice:pv.voice, guide:pv.guide, plan:pv.plan }, followup:followVal };
      if(nextVal) nr.next = nextVal;
      DB.counsel.unshift(nr);
      save();
      toast("상담을 저장했어요");
    }
    resetCounselForm();
    renderCounselList();
  }

  /* ============================================================
     3. 📝 할일·메모
     ============================================================ */
  function todayRec(){ return DB.days[TODAY_ISO] || null; }
  function todayTasks(){ var r = todayRec(); return (r && Array.isArray(r.tasks)) ? r.tasks : []; }
  function ensureToday(){ return ensureDay(TODAY_ISO); }
  function splitTodoInput(v){
    v = String(v || "").replace(/\s+/g, " ").trim();
    var m = v.match(/^(.*?)\s+((?:오늘|내일|모레|이번\s?주|다음\s?주|월|화|수|목|금|토|일)요일|오늘\s*\d{1,2}:\d{2}|~?\d{1,2}:\d{2})$/);
    if(m && m[1]) return { t: m[1].trim(), tm: m[2].replace(/\s+/g, " ") };
    return { t: v, tm: "" };
  }
  function todoDueClass(it){
    if(it.done) return "done";
    var tm = String(it.tm || "");
    return /(오늘|~|마감|09:00)/.test(tm) ? "hot" : "";
  }
  /* v1.1.0 — 📝 할일 날짜 넘기기: 지금 보고 있는 날짜(기본 오늘) · DB.days[날짜].tasks 그대로 사용해
     태블릿 학급일지 · 드라이브 동기화와 100% 호환 */
  var todoDateISO = TODAY_ISO;
  function todoRec(){ return DB.days[todoDateISO] || null; }
  function todoTasks(){ var r = todoRec(); return (r && Array.isArray(r.tasks)) ? r.tasks : []; }
  function ensureTodoDay(){ return ensureDay(todoDateISO); }
  function todoRelLabel(k){
    var diff = Math.round((parseISO(k).getTime() - parseISO(TODAY_ISO).getTime()) / 86400000);
    if(diff === 0) return "오늘";
    if(diff === 1) return "내일";
    if(diff === 2) return "모래";
    if(diff === -1) return "어제";
    if(diff === -2) return "그저께";
    return (diff > 0 ? diff + "일 뒤" : Math.abs(diff) + "일 전");
  }
  function setTodoDate(k){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(k || ""))) return;
    todoDateISO = k;
    renderTodo();
  }
  function renderTodo(){
    var tasks = todoTasks();
    var done = tasks.filter(function(t){ return t && t.done; }).length;
    $("#todoDateLabel").textContent = koDate(todoDateISO);
    var rel = $("#todoRel"), dow = $("#todoDow");
    if(rel) rel.textContent = todoRelLabel(todoDateISO) === "오늘" ? "오늘" : todoRelLabel(todoDateISO);
    if(dow) dow.textContent = todoDateISO === TODAY_ISO ? "" : (todoDateISO.slice(0, 4) + "." + todoDateISO.slice(5, 7) + "." + todoDateISO.slice(8, 10));
    var tbtn = $("#todoTodayBtn"); if(tbtn) tbtn.hidden = (todoDateISO === TODAY_ISO);
    $("#todoBadge").textContent = done + " / " + tasks.length + " 완료";
    $("#todoList").innerHTML = tasks.length ? tasks.map(function(it, i){
      var tm = String(it.tm || "");
      var chip = it.done ? (tm || "완료") : (tm || "");
      return '<li class="todo' + (it.done ? " done" : "") + '" data-todo="' + i + '">' +
        '<span class="cb">' + (it.done ? "✓" : "") + '</span>' +
        '<span class="t-txt">' + esc(it.t || "") + '</span>' +
        (chip ? '<span class="t-due ' + todoDueClass(it) + '">' + esc(chip) + '</span>' : "") +
        '<button class="row-x" type="button" data-tododel="' + i + '" aria-label="할 일 삭제">✕</button></li>';
    }).join("") : ('<li class="todo-empty att-empty">' + (todoDateISO === TODAY_ISO ? "오늘 할 일을 적어 보세요" : koDate(todoDateISO) + "에는 적어 둔 할 일이 없어요") + '</li>');
  }
  function memoLines(){
    var r = todayRec();
    var s = (r && r.work && typeof r.work.memo === "string") ? r.work.memo : "";
    return s.split("\n").map(function(x){ return x.trim(); }).filter(Boolean);
  }
  function setMemoLines(lines){
    var r = ensureToday();
    r.work = r.work || { memo:"", strokes:[] };
    r.work.memo = lines.join("\n");
    if(!Array.isArray(r.work.strokes)) r.work.strokes = [];
    save();
    renderMemo();
  }
  var memoEditIdx = -1;
  function renderMemo(){
    var lines = memoLines();
    var html = lines.map(function(t, i){
      if(memoEditIdx === i){
        return '<div class="memo-line" data-mi="' + i + '"><i>✎</i><input class="memo-edit" type="text" maxlength="160" value="' + esc(t) + '" aria-label="메모 수정"></div>';
      }
      return '<div class="memo-line" data-mi="' + i + '"><i>•</i><span>' + esc(t) + '</span><button class="ml-x" type="button" data-memodel="' + i + '" aria-label="메모 삭제">✕</button></div>';
    }).join("");
    if(memoEditIdx < 0) html += '<div class="memo-line ghost" data-memoghost="1"><i>✎</i><span>떠오른 업무 한 줄…</span></div>';
    $("#memoBox").innerHTML = html;
    if(memoEditIdx >= 0){
      var inp = $("#memoBox .memo-edit");
      if(inp){ try{ inp.focus(); inp.select(); }catch(e){} }
    }
    var mem = $("#memoState");
    if(mem) mem.textContent = "✓ 저장됨";
  }
  function commitMemoEdit(){
    var inp = $("#memoBox .memo-edit"); if(!inp) return;
    var idx = memoEditIdx; if(idx < 0) return;
    memoEditIdx = -1;
    var v = String(inp.value || "").trim();
    var arr = memoLines();
    if(idx >= arr.length){ if(v) arr.push(v); }
    else if(!v) arr.splice(idx, 1);
    else arr[idx] = v;
    setMemoLines(arr);
  }
  /* 태블릿 교무수첩 › 회의록 (읽기 호환) */
  function recentMeetings(){
    var list = (DB.meetings || []).filter(function(m){ return m && (m.title || m.agenda || m.discuss || m.decision || m.body); });
    list.sort(function(a, b){ return String(b.date || "").localeCompare(String(a.date || "")); });
    return list.slice(0, 3);
  }
  function renderMeetings(){
    var list = recentMeetings();
    var box = $("#meetBox");
    if(!list.length){ box.hidden = true; $("#meetList").innerHTML = ""; return; }
    box.hidden = false;
    $("#meetList").innerHTML = list.map(function(m){
      var d = String(m.date || "");
      return '<li><button class="meet-item" type="button" data-meet="' + esc(String(m.id)) + '"><b>🗣️ ' + esc(m.title || "회의록") + '</b><span>' + esc(d ? mdLabel(d) : "") + '</span></button></li>';
    }).join("");
  }
  function openMeetSheet(id){
    var m = (DB.meetings || []).filter(function(x){ return String(x.id) === String(id); })[0];
    if(!m){ toast("회의록을 찾지 못했어요"); return; }
    var d = String(m.date || "");
    var html = '<div class="cd-top"><span class="cd-who">' + esc(m.title || "회의록") + '</span>' + (d ? '<span class="cd-date">' + esc(d.slice(0, 4) + "." + d.slice(5, 7) + "." + d.slice(8, 10) + (DOW[parseISO(d).getDay()] ? " (" + DOW[parseISO(d).getDay()] + ")" : "")) + '</span>' : "") + '</div>';
    var parts = "";
    function blk(k, v){ v = String(v || "").trim(); if(v) parts += '<div class="cd-part"><div class="k">' + k + '</div><div class="v">' + esc(v) + '</div></div>'; }
    blk("① 안건", m.agenda); blk("② 논의", m.discuss); blk("③ 결정", m.decision); blk("④ 내용", m.body);
    var f = [];
    (m.roles || []).forEach(function(r){ if(r && (r.who || r.task)) f.push("👤 " + (r.who || "나") + (r.task ? " — " + r.task : "")); });
    (m.todos || []).forEach(function(t){ if(t && t.t) f.push("🔔 " + t.t + (t.due ? " (" + mdLabel(t.due) + ")" : "") + (t.done ? " ✓" : "")); });
    (m.plans || []).forEach(function(pl){ if(pl) f.push("🗓️ " + pl); });
    if(f.length) parts += '<div class="cd-part"><div class="k">④ 후속 조치</div><div class="v">' + esc(f.join("\n")) + '</div></div>';
    $("#mtTitle").textContent = "🗣️ 회의록";
    $("#mtBody").innerHTML = html + '<div class="cd-parts">' + (parts || '<div class="cd-part"><div class="v">적힌 내용이 없어요</div></div>') + '</div>';
    openSheet("meetSheet");
  }

  /* ============================================================
     4. 📋 조회·문구
     ============================================================ */
  var phNameNo = null;
  function phNameRaw(){ if(phNameNo == null) return ""; var s = byNo(phNameNo); return s ? s.name : ""; }
  function renderPhNameRow(){
    var raw = phNameRaw();
    var nm = noticeGivenName(raw);
    $("#phNameAv").textContent = phNameNo != null && byNo(phNameNo) ? byNo(phNameNo).no : "👤";
    $("#phNameTxt").textContent = phNameNo != null && byNo(phNameNo) ? (phNameNo + "번 " + byNo(phNameNo).name) : "학생 고르기";
    $("#phNameHint").textContent = nm ? ("OO(이) → " + nm + (noticeHasBatchim(nm) ? "이" : "")) : "OO(이) 자리에 이름이 들어가요";
  }
  function renderPhrases(){
    var live = noticeLive();
    var rows = live.map(function(t){ return { id:t.id, title:t.title, cat:t.cat || "안내", desc:noticeDesc(t) }; });
    rows.push({ id:"__field__", title:"체험학습 승인 문구", cat:"출결", desc:"하이톡 승인용" });
    /* r6 — 경조사 안내 문구는 가족상·결혼 둘 다 따로 꺼내 쓸 수 있게 (복사 시 양식 고정) */
    rows.push({ id:"__event_ber__", title:"경조사(가족상) 안내", cat:"출결", desc:"출석인정결석 안내" });
    rows.push({ id:"__event_mar__", title:"경조사(결혼) 안내", cat:"출결", desc:"출석인정결석 안내" });
    /* v1.1.0 r5 — 최근 결석 › 법정전염병 기록으로 만드는 법정감염병 안내 문구 */
    rows.push({ id:"__infect__", title:"법정감염병 출석인정결석 안내", cat:"출결", desc:"출석인정결석 안내" });
    $("#phCount").textContent = rows.length + "개";
    $("#phList").innerHTML = rows.map(function(r){
      return '<li class="phrase"><button class="ph-main" type="button" data-ph-view="' + esc(r.id) + '"><b>' + esc(r.title) + '</b><span><em class="cat">' + esc(r.cat) + '</em><span class="ph-desc">' + esc(r.desc) + '</span></span></button>' +
        '<button class="copy-btn" type="button" data-ph-copy="' + esc(r.id) + '">📋 복사</button></li>';
    }).join("");
    renderPhNameRow();
  }
  function copyTemplate(id){
    var t = noticeLive().filter(function(x){ return x.id === id; })[0];
    if(!t){ toast("문구를 찾지 못했어요"); return; }
    copyTextWithToast(noticeWithName(t.body, phNameRaw()), "안내 문구를 복사했어요", "복사하지 못했어요 · 문구를 길게 눌러 복사해 주세요");
  }
  var phEditId = "";
  function updatePhPreview(){
    var raw = String($("#phBodyIn").value || "");
    $("#phPreview").textContent = raw.trim() ? noticeWithName(raw, phNameRaw()) : "본문을 적으면 여기에 미리 보여요";
  }
  function openPhraseEdit(id){
    phEditId = id || "";
    var t = phEditId ? noticeLive().filter(function(x){ return x.id === phEditId; })[0] : null;
    if(phEditId && !t) phEditId = "";
    $("#phModalTitle").textContent = phEditId ? "✏️ 안내 문구 수정" : "📋 안내 문구 추가";
    $("#phTitleIn").value = t ? t.title : "";
    $("#phCatIn").value = t ? (t.cat || "") : "";
    $("#phBodyIn").value = t ? t.body : "";
    $("#phFootDel").hidden = !phEditId;
    updatePhPreview();
    openSheet("phraseSheet");
    setTimeout(function(){ try{ $("#phTitleIn").focus(); }catch(e){} }, 60);
  }
  function savePhrase(){
    var title = String($("#phTitleIn").value || "").trim();
    var cat = String($("#phCatIn").value || "").trim();
    var body = String($("#phBodyIn").value || "");
    if(!title){ toast("제목을 적어 주세요"); try{ $("#phTitleIn").focus(); }catch(e){} return; }
    if(!body.trim()){ toast("본문을 적어 주세요"); try{ $("#phBodyIn").focus(); }catch(e){} return; }
    var now = Date.now();
    if(phEditId){
      DB.noticeTemplates.forEach(function(t){
        if(t && t.id === phEditId){ t.title = title; t.cat = cat; t.body = body; t.updatedAt = now; t.deleted = false; t.delAt = 0; }
      });
      save();
      closeSheet("phraseSheet");
      renderPhrases();
      toast("안내 문구를 고쳤어요");
    } else {
      DB.noticeTemplates.push({ id:"nt" + now + "_" + Math.random().toString(36).slice(2, 6), title:title, cat:cat, body:body, builtin:false, updatedAt:now, deleted:false, delAt:0 });
      save();
      closeSheet("phraseSheet");
      renderPhrases();
      toast("안내 문구를 담았어요");
    }
  }
  function deletePhrase(){
    var t = DB.noticeTemplates.filter(function(x){ return x && x.id === phEditId; })[0];
    if(!t) return;
    askConfirm("안내 문구 삭제", "‘" + t.title + "’ 문구를 보관함에서 지워요.", function(){
      t.deleted = true; t.delAt = Date.now(); t.updatedAt = t.delAt;
      save();
      closeSheet("phraseSheet");
      renderPhrases();
      toast("안내 문구를 지웠어요");
    }, "지우기");
  }

  /* ---------------- 학생 빠른 조회 (이 폰에만) ---------------- */
  var lookNo = null, stuQuery = "";
  function studentViewList(){
    var loc = localStuRows();
    var byNoLoc = {};
    loc.forEach(function(r){ byNoLoc[Number(r.no)] = r; });
    var out = [];
    (DB.students || []).forEach(function(s){
      var l = byNoLoc[Number(s.no)] || {};
      out.push(Object.assign({}, l, { no:Number(s.no), name: l.name || s.name, gender: l.gender || s.gender || "" }));
    });
    loc.forEach(function(r){ if(!out.some(function(x){ return Number(x.no) === Number(r.no); })) out.push(Object.assign({}, r)); });
    out.sort(function(a, b){ return Number(a.no) - Number(b.no); });
    return out;
  }
  function stuFiltered(){
    var all = studentViewList();
    var q = String(stuQuery || "").trim();
    if(!q) return all;
    return all.filter(function(s){ return stuMatchesQuery(s, q); });
  }
  function renderStudents(){
    var all = studentViewList();
    var list = stuFiltered();
    if(lookNo == null || !all.some(function(s){ return Number(s.no) === Number(lookNo); })){
      lookNo = list.length ? Number(list[0].no) : (all.length ? Number(all[0].no) : null);
    }
    if(list.length && !list.some(function(s){ return Number(s.no) === Number(lookNo); })) lookNo = Number(list[0].no);
    $("#stuChips").innerHTML = list.map(function(s){
      return '<button class="schip' + (Number(s.no) === Number(lookNo) ? " on" : "") + '" type="button" data-stu="' + s.no + '"><b>' + s.no + '</b> ' + esc(s.name) + '</button>';
    }).join("");
    var wrap = $("#stuPanelWrap");
    if(!all.length){
      wrap.innerHTML = '<div class="stu-panel"><div class="stu-empty">아직 학생 명단이 없어요.<br>⚙️ 설정 › 동기화로 태블릿 명단을 불러오거나<br>📥 CSV로 이 폰에 명단을 넣어 주세요.</div></div>';
      return;
    }
    var s = null;
    for(var i = 0; i < all.length; i++){ if(Number(all[i].no) === Number(lookNo)){ s = all[i]; break; } }
    if(!s){
      wrap.innerHTML = '<div class="stu-panel"><div class="stu-empty">‘' + esc(stuQuery.trim()) + '’ 학생을 찾지 못했어요</div></div>';
      return;
    }
    var hasLocal = !!(s.dropoff || s.allergy || s.phone);
    var dp = dropoffInfo(s.dropoff);
    var algs = allergyTags(s.allergy);
    var guardian = s.guardian || (s.phone ? "" : "");
    var html = '<div class="stu-panel">' +
      '<div class="stu-head"><span class="av">' + s.no + '</span><div class="stu-name"><b>' + esc(s.name) + '</b><small>' + esc(s.no + "번" + (s.gender ? " · " + s.gender : "")) + '</small></div><span class="stu-quarter">' + quarterOfToday() + '분기 하교</span></div>' +
      '<div class="kv-row"><span class="k">🚸 하교</span><span class="v">' + (dp ? '<b>' + esc(dp.ic + " " + dp.way) + '</b>' + dp.subs.map(function(x){ return '<em>' + esc(x) + '</em>'; }).join("") : '<span class="none">—</span>') + '</span></div>' +
      '<div class="kv-row"><span class="k">⚠️ 알레르기</span><span class="v">' + (algs.length ? algs.map(function(x){ return '<span class="alg">' + esc(x) + '</span>'; }).join("") : '<span class="none">—</span>') + '</span></div>' +
      '<div class="kv-row"><span class="k">📞 연락처</span><span class="v">' + (s.phone ? (guardian ? '<b>' + esc(guardian) + '</b> ' : "") + esc(s.phone) + ' <button class="tiny-copy" type="button" data-copyphone="' + esc(s.phone) + '" aria-label="연락처 복사">⧉</button>' : '<span class="none">—</span>') + '</span></div>' +
    '</div>';
    if(!hasLocal) html += '<div class="stu-csvhint">📥 <button class="link-btn" type="button" data-opencsv="1">CSV 불러오기</button> 로 하교·알레르기·연락처를 채우면 여기에 보여요</div>';
    wrap.innerHTML = html;
  }
  function renderCsvStatus(){
    var st = loadLocalStu();
    var el = $("#csvStatus");
    if(!el) return;
    if(st && !st.demo) el.textContent = "✓ 지금 이 폰에 저장된 학생: " + st.rows.length + "명 (드라이브·시트에는 올리지 않아요)";
    else if(DB.mode === "demo") el.textContent = "지금은 예시 더미 5명이 보여요 · 실제 명단 CSV를 고르면 바뀌어요";
    else el.textContent = "아직 이 폰에 저장된 CSV가 없어요.";
  }
  function downloadSampleCSV(){
    var rows = [["번호","이름","성별","하교","알레르기","보호자","연락처"]];
    DEMO_LOCAL_STU.forEach(function(s){ rows.push([s.no, s.name, s.gender, s.dropoff, s.allergy, s.guardian, s.phone]); });
    var csv = "\uFEFF" + rows.map(function(r){ return r.map(function(c){ var v = String(c == null ? "" : c); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
    if(downloadText("classlog-mini-학생명단-예시.csv", csv, "text/csv;charset=utf-8")) toast("예시 CSV를 내려받았어요");
    else toast("이 브라우저에서는 내려받기를 지원하지 않아요");
  }

  /* ---------------- 계정 · 특별실 비번 ---------------- */
  var pwShown = {};
  var credEdit = { cat:"school", id:null, kind:"school" };
  function credKey(cat, r){ return cat + "::" + r.id; }
  function renderCreds(){
    var rows = (DB.info.school || []).map(function(r){ return { cat:"school", r:r }; }).concat((DB.info.rooms || []).map(function(r){ return { cat:"room", r:r }; }));
    var host = $("#credList");
    if(!rows.length){ host.innerHTML = '<li class="cred-empty">계정·특별실 비번이 없어요 · <b>＋ 추가</b>로 넣거나 동기화하세요</li>'; return; }
    host.innerHTML = rows.map(function(x){
      var k = credKey(x.cat, x.r);
      var shown = !!pwShown[k] && !!x.r.pw;
      return '<li data-cred-cat="' + x.cat + '" data-cred-id="' + esc(x.r.id) + '">' +
        '<button class="cred-l" type="button" data-cred-edit="' + x.cat + '|' + esc(x.r.id) + '" title="눌러서 수정"><b>' + esc(x.r.label) + '</b>' + (x.r.idv ? '<span class="cred-id">' + esc(x.r.idv) + '</span>' : "") + '</button>' +
        '<span class="pw' + (shown ? " shown" : "") + '">' + (shown ? esc(x.r.pw) : "••••••••") + '</span>' +
        '<button class="cred-btn" type="button" data-cred-eye="' + x.cat + '|' + esc(x.r.id) + '" aria-label="' + (shown ? "비밀번호 숨기기" : "비밀번호 보기") + '" title="' + (shown ? "숨기기" : "보기") + '">' + (shown ? "🕶" : "👀") + '</button>' +
        '<button class="cred-btn" type="button" data-cred-copy="' + x.cat + '|' + esc(x.r.id) + '">⧉ 복사</button>' +
      '</li>';
    }).join("");
  }
  function credFind(cat, id){
    var arr = cat === "school" ? (DB.info.school || []) : (DB.info.rooms || []);
    for(var i = 0; i < arr.length; i++){ if(String(arr[i].id) === String(id)) return arr[i]; }
    return null;
  }
  function openCredSheet(cat, id){
    credEdit = { cat: cat === "room" ? "room" : "school", id: id || null };
    var c = id ? credFind(credEdit.cat, id) : null;
    credEdit.id = c ? c.id : null;
    $("#credTitle").textContent = c ? "🔑 " + c.label + " 수정" : (credEdit.cat === "school" ? "🏫 학교 계정 추가" : "🚪 특별실 비번 추가");
    $("#credLabel").value = c ? c.label : "";
    $("#credIdv").value = c ? (c.idv || "") : "";
    $("#credPw").value = c ? (c.pw || "") : "";
    $("#credMemo").value = c ? (c.memo || "") : "";
    $("#credDel").hidden = !c;
    $$("#credCatSeg button").forEach(function(b){ b.classList.toggle("on", b.dataset.cat === credEdit.cat); });
    openSheet("credSheet");
    setTimeout(function(){ try{ $("#credLabel").focus(); }catch(e){} }, 60);
  }
  function saveCred(){
    var label = String($("#credLabel").value || "").trim();
    var pw = String($("#credPw").value || "").trim();
    if(!label){ toast("이름을 적어 주세요."); try{ $("#credLabel").focus(); }catch(e){} return; }
    if(!pw){ toast("비밀번호를 적어 주세요."); try{ $("#credPw").focus(); }catch(e){} return; }
    var arr = credEdit.cat === "school" ? DB.info.school : DB.info.rooms;
    if(credEdit.id){
      var c = credFind(credEdit.cat, credEdit.id);
      if(c){ c.label = label; c.idv = String($("#credIdv").value || "").trim(); c.pw = pw; c.memo = String($("#credMemo").value || "").trim(); }
      save(); closeSheet("credSheet"); renderCreds();
      toast("저장했어요.");
    } else {
      arr.push({ id:"k" + Date.now() + "_" + Math.floor(Math.random() * 90 + 10), label:label, idv:String($("#credIdv").value || "").trim(), pw:pw, memo:String($("#credMemo").value || "").trim() });
      save(); closeSheet("credSheet"); renderCreds();
      toast("‘" + label + "’을(를) 추가했어요.");
    }
  }
  function deleteCred(){
    if(!credEdit.id) return;
    var c = credFind(credEdit.cat, credEdit.id);
    if(!c) return;
    askConfirm("계정 · 비번 삭제", "‘" + c.label + "’을(를) 지워요.", function(){
      if(credEdit.cat === "school") DB.info.school = (DB.info.school || []).filter(function(x){ return String(x.id) !== String(credEdit.id); });
      else DB.info.rooms = (DB.info.rooms || []).filter(function(x){ return String(x.id) !== String(credEdit.id); });
      save(); closeSheet("credSheet"); renderCreds();
      toast("지웠어요.");
    }, "지우기");
  }

  /* ============================================================
     학생 고르기 시트
     ============================================================ */
  var pick = { mode:"single", sel:[], cb:null };
  function openPicker(opts){
    opts = opts || {};
    pick.mode = opts.multi ? "multi" : "single";
    pick.sel = (opts.selected || []).filter(function(x){ return x != null; }).map(Number);
    pick.cb = opts.onPick || null;
    $("#pickTitle").textContent = opts.title || "학생 고르기";
    $("#pickSearch").value = "";
    $("#pickFoot").hidden = pick.mode !== "multi";
    renderPickList("");
    openSheet("pickSheet");
  }
  function renderPickList(q){
    q = String(q || "").trim();
    var list = (DB.students || []).slice().sort(function(a, b){ return a.no - b.no; }).filter(function(s){
      return !q || stuMatchesQuery(s, q);
    });
    if(!list.length){
      $("#pickList").innerHTML = '<div class="pick-empty">' + (DB.students.length ? "찾는 학생이 없어요" : "학생 명단이 비어 있어요 · ⚙️ 설정 › 동기화로 명단을 불러와 주세요") + '</div>';
      return;
    }
    $("#pickList").innerHTML = list.map(function(s){
      var on = pick.sel.indexOf(Number(s.no)) >= 0;
      return '<button class="pick-item' + (on ? " on" : "") + '" type="button" data-pick="' + s.no + '">' +
        '<span class="av">' + s.no + '</span><span class="pn">' + esc(s.no + ". " + s.name) + '</span>' +
        (pick.mode === "multi" ? '<span class="ck">✓</span>' : '<span class="pg">' + esc(s.gender || "") + '</span>') + '</button>';
    }).join("");
    if(pick.mode === "multi") $("#pickOk").textContent = "고르기 (" + pick.sel.length + "명)";
  }

  /* ============================================================
     ⚙️ 설정
     ============================================================ */
  function showSettingsPane(name){
    $$("#stTabs .st-tab").forEach(function(b){ var on = b.dataset.pane === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); });
    $$("#settingsSheet .st-pane").forEach(function(p){ p.classList.toggle("on", p.dataset.pane === name); });
  }
  function renderSettings(){
    renderThemeGrid();
    renderNightToggle();
    $("#stClassName").value = DB.className || "";
    $("#stAppUrl").value = sheetUrl();
    renderLockSettings();
    renderSyncStatus();
  }
  function renderLockSettings(){
    var um = DB.settings.unlockMode || "both";
    $$("#stUnlockSeg button").forEach(function(b){ b.classList.toggle("on", b.dataset.mode === um); });
    var st = $("#stPatState");
    if(st){ var hp = hasPatternNow(); st.textContent = hp ? "등록됨" : "미등록"; st.className = "st-chip" + (hp ? " ok" : ""); }
  }
  function renderSyncStatus(){
    var el = $("#stSyncStatus");
    if(!el) return;
    var s = loadSyncSession();
    var bits = [];
    bits.push("마지막 동기화 " + (DB.meta && DB.meta.lastSync ? DB.meta.lastSync : "—"));
    if(cloudDirty) bits.push("올릴 변경 있음");
    if(DB.mode !== "mine") bits.push("예시 학급은 올리지 않아요");
    el.textContent = bits.join(" · ");
    var mode = $("#stSyncMode");
    if(mode) mode.textContent = DB.mode === "mine" ? "모드 내 학급" : "모드 예시 학급";
    var chip = $("#stSyncChip");
    if(chip){
      chip.classList.remove("ok", "warn");
      if(!sheetUrl()){ chip.textContent = "웹앱 주소 먼저"; chip.classList.add("warn"); }
      else if(s){ var d = s.exp ? Math.max(0, Math.ceil((s.exp - Date.now()) / 86400000)) : 0; chip.textContent = "로그인됨" + (d ? " · " + d + "일 남음" : ""); chip.classList.add("ok"); }
      else { chip.textContent = "로그인 안 됨"; chip.classList.add("warn"); }
    }
    var lo = $("#stSyncLogout"); if(lo) lo.hidden = !s;
    var lb = $("#stSyncLogin"); if(lb) lb.textContent = s ? "다시 로그인" : "로그인";
  }
  function openSettings(pane){
    renderSettings();
    showSettingsPane(pane || "theme");
    openSheet("settingsSheet");
  }

  /* ============================================================
     구글 드라이브 동기화 — 학급일지와 같은 Apps Script 규약
     ============================================================ */
  function sheetUrl(){ return String((DB.meta && DB.meta.appUrl) || APPS_SCRIPT_URL || "").trim(); }
  function loadSyncSession(){
    try{
      var s = JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
      if(!s || !s.token) return null;
      if(s.exp && Number(s.exp) < Date.now()) return null;
      return s;
    }catch(e){ return null; }
  }
  function saveSyncSession(token, exp){ try{ localStorage.setItem(AUTH_KEY, JSON.stringify({ token:String(token), exp:Number(exp) || 0 })); }catch(e){} }
  function clearSyncSession(){ try{ localStorage.removeItem(AUTH_KEY); }catch(e){} }
  function syncToken(){ var s = loadSyncSession(); return s ? s.token : ""; }
  var authLostShown = 0;
  function onAuthLost(){
    clearSyncSession();
    try{ renderSyncStatus(); }catch(e){}
    renderSyncBadge();
    if(Date.now() - authLostShown < 8000) return;
    authLostShown = Date.now();
    toast("🔑 동기화 로그인이 필요해요 · ⚙️ 설정 › ☁️ 동기화에서 교사 암호를 넣어 주세요", 3000);
  }
  function apiPost(action, params, done, opts){
    opts = opts || {};
    var url = sheetUrl();
    if(!url){ if(done) done({ ok:false, code:"no_url", error:"웹앱 주소가 없어요" }); return false; }
    var body = {};
    if(params) for(var k in params) if(Object.prototype.hasOwnProperty.call(params, k)) body[k] = params[k];
    body.action = action;
    var token = syncToken();
    if(token) body.authToken = token;
    var ctrl = null;
    try{ if(typeof AbortController !== "undefined") ctrl = new AbortController(); }catch(e){ ctrl = null; }
    var timer = setTimeout(function(){ if(ctrl){ try{ ctrl.abort(); }catch(e){} } }, opts.timeout || 20000);
    var init = { method:"POST", headers:{ "Content-Type":"text/plain;charset=utf-8" }, body: JSON.stringify(body) };
    if(ctrl) init.signal = ctrl.signal;
    var req;
    try{ req = fetch(url, init); }catch(e){ clearTimeout(timer); if(done) done(null); return false; }
    req.then(function(r){ return r.text(); }).then(function(txt){
      clearTimeout(timer);
      var data = null;
      try{ data = JSON.parse(txt); }catch(e){ data = null; }
      if(!data){ if(done) done(null); return; }
      if(data.code === "unauthorized") onAuthLost();
      if(done) done(data);
    }).catch(function(){ clearTimeout(timer); if(done) done(null); });
    return true;
  }
  function syncLogin(){
    var el = $("#stSyncPw");
    var pw = el ? String(el.value || "") : "";
    if(!sheetUrl()){ toast("⚙️ 웹앱 주소를 먼저 저장해 주세요."); return; }
    if(!pw){ toast("교사 동기화 암호를 넣어 주세요."); if(el) el.focus(); return; }
    var btn = $("#stSyncLogin");
    if(btn){ btn.disabled = true; btn.textContent = "로그인 중…"; }
    apiPost("login", { password: pw }, function(res){
      if(btn) btn.disabled = false;
      if(!res){ renderSyncStatus(); toast("서버에 연결하지 못했어요 · 주소와 배포 상태를 확인해 주세요"); return; }
      if(!res.ok){ renderSyncStatus(); toast("⚠️ " + String(res.error || "로그인하지 못했어요")); if(el){ el.value = ""; el.focus(); } return; }
      saveSyncSession(res.token, res.exp);
      if(el) el.value = "";
      renderSyncStatus();
      renderSyncBadge();
      toast("🔑 동기화 로그인 완료 · " + (res.days || 30) + "일 동안 기억해요");
      pullCloudState(false).then(function(restored){ if(!restored && DB.mode === "mine") pushCloudState(false); });
    });
  }
  function syncLogout(){
    var btn = $("#stSyncLogout"); if(btn) btn.disabled = true;
    apiPost("logout", {}, function(){
      if(btn) btn.disabled = false;
      clearSyncSession();
      renderSyncStatus();
      renderSyncBadge();
      toast("동기화 로그아웃했어요 · 다음에 암호로 다시 로그인해 주세요");
    });
  }
  function cloudHasData(rem){
    if(!rem || typeof rem !== "object") return false;
    if(rem.days && Object.keys(rem.days).length) return true;
    if(Array.isArray(rem.counsel) && rem.counsel.length) return true;
    if(Array.isArray(rem.students) && rem.students.length) return true;
    if(Array.isArray(rem.meetings) && rem.meetings.length) return true;
    if(rem.info && (((rem.info.school || []).length) || ((rem.info.rooms || []).length))) return true;
    if(Array.isArray(rem.noticeTemplates) && rem.noticeTemplates.some(function(t){ return t && !t.deleted && !t.builtin; })) return true;
    return false;
  }
  function localRecordCount(){
    var n = 0;
    Object.keys(DB.days || {}).forEach(function(k){
      var r = DB.days[k]; if(!r) return;
      if((r.attendance || []).length || (r.strokes || []).length || String(r.memo || "").trim() || String(r.journal || "").trim() || String((r.work || {}).memo || "").trim()) n++;
    });
    n += (DB.counsel || []).length;
    n += (DB.records || []).length;
    return n;
  }
  function buildBackupData(){
    var copy = clone(DB);
    if(Array.isArray(copy.students)) copy.students = copy.students.map(function(s){ return { no:s.no, name:s.name, gender:s.gender || "" }; });
    if(copy.settings){
      /* 🔐 잠금 비번·패턴 원문과 잠금 방식·스위치는 절대 올리지 않아요 (기기에만 저장 · 서버도 스트립) */
      ["pw","pattern","appLock","unlockMode","autoLock","syncPassword"].forEach(function(k){ try{ delete copy.settings[k]; }catch(e){} });
    }
    /* 로컬 CSV 는 DB 바깥(localStorage 별도 키) — 여기 들어가지 않아요 */
    return copy;
  }
  /* 2026-12-28 — 저장 후 1초 디바운스 뒤 조용히 올려요 · 올리는 중이면 잠시 뒤 다시 */
  function scheduleCloudPush(delay){
    if(!sheetUrl() || !syncToken() || DB.mode !== "mine") return;
    clearTimeout(cloudPushTimer);
    cloudPushTimer = setTimeout(function(){ cloudPushTimer = null; cloudPushSoon(); }, delay == null ? CLOUD_PUSH_DEBOUNCE : delay);
  }
  function cloudPushSoon(){
    if(!sheetUrl() || !syncToken() || DB.mode !== "mine") return;
    if(!cloudDirty) return;
    if(cloudBusy){ scheduleCloudPush(700); return; }
    pushCloudState(true).then(function(ok){
      if(ok && cloudDirty) scheduleCloudPush(300);      /* 보내는 사이 또 바뀌었으면 이어서 올려요 */
    });
  }
  function pushCloudState(silent, opts){
    opts = opts || {};
    var url = sheetUrl();
    if(!url || cloudBusy) return Promise.resolve(false);
    if(DB.mode !== "mine") return Promise.resolve(false);
    var token = syncToken();
    if(!token){ renderSyncStatus(); return Promise.resolve(false); }
    cloudBusy = true;
    renderSyncBadge();
    var revAtPush = (DB.meta && DB.meta.syncRev) || 0;
    DB.settings.lastBackup = Date.now();
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(DB)); }catch(e){}
    var body = JSON.stringify({ action:"save", authToken:token, auto:!!silent, restore:!!opts.restore, data: buildBackupData() });
    function post(keepalive){
      var o = { method:"POST", headers:{ "Content-Type":"text/plain;charset=utf-8" }, body: body };
      if(keepalive) o.keepalive = true;
      return fetch(url, o);
    }
    var req;
    try{ req = post(!!opts.keepalive); }catch(e){ req = post(false); }
    return req.then(function(r){ return r.json(); }).catch(function(){
      if(opts.keepalive) return post(false).then(function(r){ return r.json(); });
      throw new Error("push failed");
    }).then(function(res){
      cloudBusy = false;
      renderSyncStatus();
      renderSyncBadge();
      if(res && res.code === "unauthorized"){ onAuthLost(); return false; }
      if(res && res.ok){
        if(((DB.meta && DB.meta.syncRev) || 0) === revAtPush) cloudDirty = false;
        DB.meta.lastSync = timeLabel(new Date());
        DB.meta.lastSyncAt = lastCloudOkAt = Date.now();
        save({ noSync: true });
        renderSyncStatus();
        renderSyncBadge();
        if(!silent) toast("☁️ 드라이브에 저장했어요");
        return true;
      }
      if(!silent) toast("☁️ 저장하지 못했어요 · " + ((res && res.error) || "서버 응답이 없어요"));
      return false;
    }).catch(function(){
      cloudBusy = false;
      renderSyncStatus();
      renderSyncBadge();
      if(!silent) toast("☁️ 서버에 연결하지 못했어요");
      return false;
    });
  }
  /* r4 — 다른 기기에서 옛 단일 기록과 기간 기록이 섞여 병합해도 중복이 남지 않게
     기간 안의 같은 출결(옛 병결 등) 단일 기록을 기간 기록 쪽으로 정리해요 */
  function dedupeAttPeriods(){
    var spans = [];
    Object.keys(DB.days || {}).forEach(function(k){
      ((DB.days[k] && DB.days[k].attendance) || []).forEach(function(a){
        if(!a || a.s === "field") return;
        var pp = attPeriodOf(a);
        if(pp) spans.push({ no:Number(a.no), src:k, start:pp.start, end:pp.end, s:a.s, sub:a.sub || "" });
      });
    });
    if(!spans.length) return;
    spans.forEach(function(sp){
      Object.keys(DB.days || {}).forEach(function(k){
        if(k === sp.src || k < sp.start || k > sp.end) return;
        var arr = (DB.days[k] && DB.days[k].attendance) || [];
        for(var i = arr.length - 1; i >= 0; i--){
          var b = arr[i];
          if(!b) continue;
          if(Number(b.no) !== sp.no) continue;
          if(attPeriodOf(b)) continue;
          if(String(b.s || "") === sp.s && String(b.sub || "") === sp.sub) arr.splice(i, 1);
        }
      });
    });
  }
  function mergeAttList(local, rem){
    var out = [], seen = {}, localByNo = {};
    (local || []).forEach(function(a){ if(a && Number(a.no)) localByNo[Number(a.no)] = a; });
    (rem || []).forEach(function(a){
      if(!a || !Number(a.no)) return;
      var o = { no:Number(a.no), s:a.s || "att", sub:a.sub || "", reason:a.reason || "" };
      if(a.time != null && a.time !== "") o.time = a.time;
      if(a.docs && typeof a.docs === "object") o.docs = clone(a.docs);
      ["fieldKind","fieldStart","fieldEnd","fieldDays","fieldDest"].forEach(function(k){ if(a[k] != null && a[k] !== "") o[k] = a[k]; });
      if(Array.isArray(a.excludedDates) && a.excludedDates.length) o.excludedDates = a.excludedDates.slice();
      /* r6 — 태블릿 백업에 excludedDates(“이 날만 빼기”)가 빠져 있어도 미니가 가진 건 지키기 */
      else if(localByNo[Number(a.no)] && Array.isArray(localByNo[Number(a.no)].excludedDates) && localByNo[Number(a.no)].excludedDates.length) o.excludedDates = localByNo[Number(a.no)].excludedDates.slice();
      /* r4 — 수정으로 여러 날(기간)이 된 출결의 기간 정보도 보존 */
      if(a.start && a.end){ o.start = a.start; o.end = a.end; if(Array.isArray(a.days)) o.days = a.days.slice(); }
      out.push(o); seen[Number(a.no)] = true;
    });
    (local || []).forEach(function(a){ if(!a || !Number(a.no) || seen[Number(a.no)]) return; out.push(clone(a)); });
    out.sort(function(a, b){ return Number(a.no) - Number(b.no); });
    return out;
  }
  function mergeDay(local, rem){
    var base = blankDay();
    if(rem && typeof rem === "object"){
      base.periods = Array.isArray(rem.periods) ? clone(rem.periods) : [];
      base.notices = Array.isArray(rem.notices) ? clone(rem.notices) : [];
      base.tasks = Array.isArray(rem.tasks) ? clone(rem.tasks) : [];
      base.memo = rem.memo == null ? "" : String(rem.memo);
      base.strokes = Array.isArray(rem.strokes) ? clone(rem.strokes) : [];
      base.attendance = mergeAttList([], rem.attendance);
      base.journal = rem.journal == null ? "" : String(rem.journal);
      base.pnotes = (rem.pnotes && typeof rem.pnotes === "object" && !Array.isArray(rem.pnotes)) ? clone(rem.pnotes) : {};
      base.work = (rem.work && typeof rem.work === "object" && !Array.isArray(rem.work)) ? clone(rem.work) : { memo:"", strokes:[] };
      if(!Array.isArray(base.work.strokes)) base.work.strokes = [];
      if(typeof base.work.memo !== "string") base.work.memo = "";
      Object.keys(rem).forEach(function(k){ if(!(k in base) && rem[k] !== undefined) base[k] = clone(rem[k]); });
    }
    if(!local) return base;
    if(!base.periods.length) base.periods = clone(local.periods || []);
    if(!base.notices.length) base.notices = clone(local.notices || []);
    if(!base.tasks.length) base.tasks = clone(local.tasks || []);
    if(!String(base.memo || "").trim()) base.memo = local.memo || "";
    if(!base.strokes.length) base.strokes = clone(local.strokes || []);
    if(!String(base.journal || "").trim()) base.journal = local.journal || "";
    var lw = (local.work && typeof local.work === "object") ? local.work : {};
    if(!String(base.work.memo || "").trim() && String(lw.memo || "").trim()) base.work.memo = lw.memo;
    if(!(Array.isArray(base.work.strokes) && base.work.strokes.length) && Array.isArray(lw.strokes) && lw.strokes.length) base.work.strokes = lw.strokes;
    var lp = (local.pnotes && typeof local.pnotes === "object") ? local.pnotes : {};
    Object.keys(lp).forEach(function(k){
      var r = base.pnotes[k];
      if(!r || (!String(r.memo || "").trim() && !(Array.isArray(r.strokes) && r.strokes.length))) base.pnotes[k] = lp[k];
    });
    base.attendance = mergeAttList(local.attendance, base.attendance);
    Object.keys(local).forEach(function(k){ if(!(k in base)) base[k] = local[k]; });
    return base;
  }
  function mergeStudents(rem, replace){
    rem = Array.isArray(rem) ? rem : [];
    var local = Array.isArray(DB.students) ? DB.students : [];
    if(!rem.length) return;
    if(replace || !local.length){ DB.students = rem.map(normStudent).filter(function(s){ return s.name; }); return; }
    var byNoLocal = {};
    local.forEach(function(s){ byNoLocal[Number(s.no)] = s; });
    rem.forEach(function(r){
      var cur = byNoLocal[Number(r.no)];
      if(cur){ if(r.name) cur.name = String(r.name).trim() || cur.name; if(r.gender && !cur.gender) cur.gender = String(r.gender).trim(); }
      else { var ns = normStudent(r); if(ns.name){ local.push(ns); byNoLocal[ns.no] = ns; } }
    });
    DB.students = local.sort(function(a, b){ return a.no - b.no; });
  }
  function mergeCounsel(rem, replace, remoteNewer){
    if(!Array.isArray(rem) || !rem.length) return;
    if(replace || !(DB.counsel || []).length){ DB.counsel = clone(rem); return; }
    var ids = {};
    DB.counsel.forEach(function(r){ if(r && r.id != null) ids[String(r.id)] = true; });
    rem.forEach(function(r){
      if(!r) return;
      var id = (r.id != null) ? String(r.id) : null;
      if(id == null || !ids[id]){ DB.counsel.push(clone(r)); if(id != null) ids[id] = true; return; }
      if(remoteNewer){
        /* 다른 기기에서 고친 같은 상담 — 더 나중에 저장된 백업의 내용으로 맞춰요 */
        for(var i = 0; i < DB.counsel.length; i++){
          if(DB.counsel[i] && String(DB.counsel[i].id) === id){ DB.counsel[i] = clone(r); break; }
        }
      }
    });
  }
  function mergeMeetings(rem, remoteNewer){
    if(!Array.isArray(rem) || !rem.length) return;
    if(!Array.isArray(DB.meetings)) DB.meetings = [];
    var ids = {};
    DB.meetings.forEach(function(m){ if(m && m.id != null) ids[String(m.id)] = true; });
    rem.forEach(function(m){
      if(!m || m.id == null) return;
      if(!ids[String(m.id)]){ DB.meetings.push(clone(m)); ids[String(m.id)] = true; return; }
      var local = DB.meetings.filter(function(x){ return x && String(x.id) === String(m.id); })[0];
      if(!local) return;
      if(remoteNewer){
        /* 더 나중에 저장된 백업의 회의록을 따라가요 (백업에 없는 빈 칸만 이 기기 기록 유지) */
        ["title","date","agenda","discuss","decision","body"].forEach(function(k){ if(String(m[k] || "").trim()) local[k] = m[k]; });
        ["roles","todos","plans"].forEach(function(k){ if(Array.isArray(m[k])) local[k] = clone(m[k]); });
        return;
      }
      ["agenda","discuss","decision","body"].forEach(function(k){ if(!String(local[k] || "").trim() && String(m[k] || "").trim()) local[k] = m[k]; });
      ["roles","todos","plans"].forEach(function(k){ if(!(Array.isArray(local[k]) && local[k].length) && Array.isArray(m[k]) && m[k].length) local[k] = clone(m[k]); });
      if(!local.title && m.title) local.title = m.title;
      if(!local.date && m.date) local.date = m.date;
    });
  }
  function mergeInfo(remInfo){
    if(!remInfo || typeof remInfo !== "object") return;
    DB.info = DB.info || { school:[], rooms:[], roomTable:[], jeonTable:[] };
    if(Array.isArray(remInfo.school) && remInfo.school.length) DB.info.school = normCredRows(remInfo.school);
    if(Array.isArray(remInfo.rooms) && remInfo.rooms.length) DB.info.rooms = normCredRows(remInfo.rooms);
    if(Array.isArray(remInfo.roomTable) && remInfo.roomTable.length) DB.info.roomTable = clone(remInfo.roomTable);
    if(Array.isArray(remInfo.jeonTable) && remInfo.jeonTable.length) DB.info.jeonTable = clone(remInfo.jeonTable);
  }
  function mergeSettings(rem, remoteNewer){
    if(!rem || typeof rem !== "object") return;
    DB.settings = DB.settings || {};
    /* 🎨 학급일지가 저장한 테마·밤 모드·학급 설정을 이 폰에도 */
    if(/^(yellow|pink|lavender|blue|beige|gray)$/.test(String(rem.theme || ""))) DB.settings.theme = String(rem.theme);
    if(typeof rem.nightMode === "boolean") DB.settings.nightMode = rem.nightMode;
    /* 🔐 잠금 비번·패턴·방식은 백업에 없고, 있어도 받지 않아요 (기기에만) */
    if(rem.acad && typeof rem.acad === "object"){
      DB.settings.acad = clone(rem.acad);
      if(Array.isArray(rem.acad.days)) DB.settings.acad.days = rem.acad.days.filter(function(k){ return /^\d{4}-\d{2}-\d{2}$/.test(String(k || "")); });
    }
    /* r4 — ⚙️ 편집에서 바꾼 자주 쓰는 사유도 학급일지와 주고받아요 (더 나중에 저장된 백업 쪽을 따라요) */
    if(rem.freqReasons && typeof rem.freqReasons === "object" && !Array.isArray(rem.freqReasons)){
      DB.settings.freqReasons = DB.settings.freqReasons || {};
      Object.keys(rem.freqReasons).forEach(function(k){
        if(!/^(abs_event|abs|late|early|field)$/.test(k)) return;
        var arr = rem.freqReasons[k];
        if(!Array.isArray(arr)) return;
        if(remoteNewer || !Array.isArray(DB.settings.freqReasons[k])) DB.settings.freqReasons[k] = arr.map(String);
      });
    }
    /* r2 — ⚙️ 빠른체크 편집에서 바꾼 상담 4칸 문구도 학급일지와 주고받아요 (더 나중에 저장된 백업 쪽을 따라요) */
    if(rem.counselChips && typeof rem.counselChips === "object" && !Array.isArray(rem.counselChips)){
      DB.settings.counselChips = DB.settings.counselChips || {};
      ["fact","voice","guide","plan"].forEach(function(k){
        var arr = rem.counselChips[k];
        if(!Array.isArray(arr)) return;
        if(remoteNewer || !Array.isArray(DB.settings.counselChips[k])) DB.settings.counselChips[k] = arr.map(String);
      });
    }
    if(Number(rem.lockMin) > 0) DB.settings.lockMin = Number(rem.lockMin);
    if(Number(rem.backupMs) > 0) DB.settings.backupMs = Number(rem.backupMs);
    /* 잠금 비번·패턴·잠금 방식은 백업에 없고, 있어도 받지 않아요 */
  }
  function mergeNoticeTemplates(rem, replace){
    if(!Array.isArray(rem)) return;
    if(!Array.isArray(DB.noticeTemplates)) DB.noticeTemplates = [noticeDefaultTemplate()];
    if(replace) DB.noticeTemplates = [noticeDefaultTemplate()];
    rem.forEach(function(r){
      if(!r || !r.id) return;
      var rr = normNoticeTpl(r), cur = null;
      DB.noticeTemplates.forEach(function(t){ if(t && t.id === rr.id) cur = t; });
      if(!cur){ DB.noticeTemplates.push(rr); return; }
      if(noticeTplStamp(rr) > noticeTplStamp(cur)){
        cur.title = rr.title; cur.cat = rr.cat; cur.body = rr.body;
        cur.builtin = cur.builtin || rr.builtin;
        cur.updatedAt = rr.updatedAt; cur.deleted = rr.deleted; cur.delAt = rr.delAt;
      }
    });
  }
  function mergeDB(rem, fresh, remoteNewer){
    if(!rem || typeof rem !== "object") return;
    var wasDemo = DB.mode !== "mine";
    var replacing = !!(fresh && wasDemo);
    if(replacing){
      var keep = Object.assign({}, DB.settings);
      var keepMeta = { appUrl: (DB.meta && DB.meta.appUrl) || APPS_SCRIPT_URL || "" };
      DB = { v:2, mode:"mine", className: rem.className || "우리 반", students: [], days:{}, counsel:[],
             meetings:[], noticeTemplates:[noticeDefaultTemplate()], info:{ school:[], rooms:[], roomTable:[], jeonTable:[] },
             settings: keep, meta: keepMeta };
    }
    if(rem.className) DB.className = String(rem.className);
    mergeStudents(rem.students, replacing);
    if(rem.days && typeof rem.days === "object"){
      Object.keys(rem.days).forEach(function(k){ DB.days[k] = mergeDay(DB.days[k] || null, rem.days[k]); });
    }
    try{ dedupeAttPeriods(); }catch(e){}
    mergeCounsel(rem.counsel, replacing, remoteNewer);
    mergeMeetings(rem.meetings, remoteNewer);
    mergeNoticeTemplates(rem.noticeTemplates, replacing);
    mergeInfo(rem.info);
    mergeSettings(rem.settings, remoteNewer);
    if(rem.meta && typeof rem.meta === "object" && rem.meta.calName) DB.meta.calName = rem.meta.calName;
    /* 이 앱이 직접 고치지 않는 나머지 최상위 항목(점검표·평가·누가기록·사진·예산·시간표 등)은
       백업 것을 그대로 지니고 다시 올려요 — 태블릿 기록이 사라지지 않게 */
    var MODELED = { v:1, mode:1, className:1, students:1, days:1, counsel:1, meetings:1, noticeTemplates:1, info:1, settings:1, meta:1 };
    Object.keys(rem).forEach(function(k){ if(MODELED[k]) return; DB[k] = clone(rem[k]); });
    DB.v = 2; DB.mode = "mine";
  }
  function restoreCloudBackup(rem, rRev, silent, fresh){
    var newer = (Number(rRev) || 0) > Number((DB.meta && DB.meta.syncRev) || 0);
    mergeDB(rem, fresh, newer);
    DB.meta.syncRev = Number(rRev) || 0;
    cloudDirty = false;
    if(fresh){
      var ls = loadLocalStu();
      if(ls && ls.demo){ try{ localStorage.removeItem(LOCAL_STU_KEY); }catch(e){} }
    }
    applyTheme(DB.settings.theme, { noSave:true });
    save({ noSync:true });
    renderAll();
    renderSyncStatus();
    try{ if($("#appLock") && !$("#appLock").hidden) syncLockCard("appLock"); }catch(e){}
    if(!silent) toast(fresh ? "☁️ 드라이브 백업에서 기록을 불러왔어요" : "☁️ 다른 기기 기록을 불러왔어요");
  }
  /* 백업을 받기 전에 이 기기에 아직 안 올라간 변경이 있었으면, 합친 결과를 다시 올려요 */
  function applyRemoteBackup(rem, rRev, fresh, silent){
    var hadDirty = cloudDirty;
    restoreCloudBackup(rem, rRev, silent, fresh);
    if(hadDirty && DB.mode === "mine"){
      DB.meta.syncRev = Math.max(Number(rRev) || 0, Date.now());
      cloudDirty = true;
      save({ noSync:true });
      scheduleCloudPush(500);
    }
  }
  /* 사용자가 입력칸에 타이핑 중이거나 시트(편집·설정)가 열려 있으면 화면을 덮지 않고 기다렸다가 반영 */
  function isUserEditing(){
    try{
      if(document.querySelector(".sheet:not([hidden])")) return true;
      var ae = document.activeElement;
      if(ae && ae !== document.body){
        var tag = String(ae.tagName || "").toUpperCase();
        if(tag === "TEXTAREA" || tag === "SELECT" || ae.isContentEditable) return true;
        if(tag === "INPUT"){
          var t = String(ae.type || "text").toLowerCase();
          if(!/^(button|submit|reset|checkbox|radio|range|file|color|hidden)$/.test(t)) return true;
        }
      }
    }catch(e){}
    return false;
  }
  function queueRemoteBackup(rem, rRev, fresh){
    if(isUserEditing()){
      pendingRemote = { rem:rem, rRev:rRev, fresh:!!fresh };
      if(!pendingRemoteTimer){
        pendingRemoteTimer = setInterval(function(){
          if(!pendingRemote){ clearInterval(pendingRemoteTimer); pendingRemoteTimer = null; return; }
          if(isUserEditing()) return;
          var p = pendingRemote; pendingRemote = null;
          clearInterval(pendingRemoteTimer); pendingRemoteTimer = null;
          applyRemoteBackup(p.rem, p.rRev, p.fresh, false);
        }, 400);
      }
      return;
    }
    pendingRemote = null;
    applyRemoteBackup(rem, rRev, fresh, true);
  }
  function cloudFp(f){ return String((f && f.id) || "") + "|" + String(f && f.size != null ? f.size : "") + "|" + String((f && f.updated) || ""); }
  /* 버튼·로그인에서 부르는 드라이브 불러오기 (force: 코드가 달라도 받아요) */
  function pullCloudState(silent, opts){
    opts = opts || {};
    if(!sheetUrl() || cloudPollBusy) return Promise.resolve(false);
    cloudPollBusy = true;
    return new Promise(function(resolve){
      function fin(v){ cloudPollBusy = false; resolve(v); }
      apiPost("backupList", {}, function(res1){
        if(!res1 || !res1.ok || !res1.files || !res1.files.length){ if(!silent) toast("☁️ 드라이브에 백업이 아직 없어요 · 먼저 ⬆ 올려 보세요"); fin(false); return; }
        var f = res1.files[0];
        apiPost("backupGet", { id: f.id }, function(res2){
          lastRemoteCheckedAt = Date.now();
          if(!res2 || !res2.ok || !res2.data){ if(!silent) toast("☁️ 백업을 읽지 못했어요"); fin(false); return; }
          lastRemoteFp = cloudFp(f);
          var rem = res2.data;
          var rRev = (rem.meta && Number(rem.meta.syncRev)) || Number(res2.rev) || 0;
          var lRev = (DB.meta && Number(DB.meta.syncRev)) || 0;
          var fresh = (DB.mode !== "mine") || ((localRecordCount() === 0 || (BOOT_RECORDS === 0 && !cloudFreshDone)) && !cloudDirty);
          if(opts.force){
            applyRemoteBackup(rem, rRev, fresh && cloudHasData(rem), silent);
            fin(true); return;
          }
          if(fresh && cloudHasData(rem)){ cloudFreshDone = true; applyRemoteBackup(rem, rRev, true, silent); fin(true); return; }
          if(rRev > lRev){ applyRemoteBackup(rem, rRev, false, silent); fin(true); return; }
          if(lRev > rRev){
            if(DB.mode === "mine" && BOOT_RECORDS > 0){ cloudDirty = true; cloudPushSoon(); fin(true); return; }
            fin(false); return;
          }
          fin(true);
        }, { timeout: 15000 });
      }, { timeout: 15000 });
    });
  }
  /* 12초마다 조용히 백업 확인 — 파일 지문(크기·수정시각)이 그대로면 60초에 한 번만 전체를 읽어요 */
  function cloudPollOnce(force){
    if(!sheetUrl() || !syncToken()) return;
    if(typeof document !== "undefined" && document.hidden && !force) return;
    if(cloudPollBusy) return;
    if(cloudDirty && !cloudBusy) cloudPushSoon();          /* 아직 안 올라간 변경은 먼저 올려요 */
    cloudPollBusy = true;
    apiPost("backupList", {}, function(res1){
      if(!res1 || !res1.ok || !res1.files || !res1.files.length){ cloudPollBusy = false; return; }
      var f = res1.files[0];
      var fp = cloudFp(f);
      var now = Date.now();
      if(!force && fp === lastRemoteFp && (now - lastRemoteCheckedAt) < CLOUD_REMOTE_FULL_MS){ cloudPollBusy = false; return; }
      apiPost("backupGet", { id: f.id }, function(res2){
        cloudPollBusy = false;
        lastRemoteCheckedAt = Date.now();
        if(!res2 || !res2.ok || !res2.data) return;
        lastRemoteFp = fp;
        if(cloudBusy || pendingRemote) return;             /* 올리는 중·편집 중 미룬 백업이 있으면 다음 폴링에 */
        var rem = res2.data;
        var rRev = (rem.meta && Number(rem.meta.syncRev)) || Number(res2.rev) || 0;
        var lRev = (DB.meta && Number(DB.meta.syncRev)) || 0;
        var emptyLocal = (DB.mode !== "mine") || ((localRecordCount() === 0 || (BOOT_RECORDS === 0 && !cloudFreshDone)) && !cloudDirty);
        if(emptyLocal && cloudHasData(rem)){ cloudFreshDone = true; queueRemoteBackup(rem, rRev, true); return; }
        if(rRev > lRev){ queueRemoteBackup(rem, rRev, false); return; }
        if(lRev > rRev && DB.mode === "mine" && BOOT_RECORDS > 0){ cloudDirty = true; cloudPushSoon(); }
      }, { timeout: 15000 });
    }, { timeout: 15000 });
  }
  /* 다른 앱에서 돌아오거나 화면을 켜면 바로 한 번 */
  function cloudSyncOnWake(){
    if(document.hidden) return;
    if(!sheetUrl() || !syncToken()) return;
    if(cloudDirty && !cloudBusy) cloudPushSoon();
    cloudPollOnce(true);
  }
  function flushCloudNow(){
    if(!sheetUrl() || DB.mode !== "mine" || !cloudDirty) return;
    pushCloudState(true, { keepalive:true });
  }

  /* ---------------- JSON 내보내기 · 가져오기 · 예시 되돌리기 ---------------- */
  function exportJSON(){
    var name = "classlog-mini-backup-" + TODAY_ISO.replace(/-/g, "") + ".json";
    if(downloadText(name, JSON.stringify(buildBackupData(), null, 1), "application/json;charset=utf-8")) toast("📥 " + name + " 내려받았어요");
    else toast("이 브라우저에서는 내려받기를 지원하지 않아요");
  }
  function importOBJ(obj){
    if(!obj || typeof obj !== "object" || (!obj.days && !obj.counsel && !obj.students)){ toast("학급일지 백업 파일이 아니에요"); return; }
    mergeDB(obj, DB.mode !== "mine");
    DB.mode = "mine";
    applyTheme(DB.settings.theme, { noSave:true });
    save();
    renderAll();
    renderSyncStatus();
    toast("📥 백업을 가져왔어요 · " + (DB.students.length) + "명");
  }

  /* ---------------- 🔄 웹앱 새로고침 (학급일지와 같은 구조) ---------------- */
  var webReloading = false;
  function reloadWebApp(){
    if(webReloading) return;
    webReloading = true;
    var btn = $("#btnWebReload");
    if(btn){ btn.disabled = true; btn.textContent = "⏳ 최신 판 확인 중…"; }
    try{ toast("🔄 캐시를 지우고 최신 판을 불러오는 중이에요…"); }catch(e){}
    var opened = false;
    function go(){
      if(opened) return;
      opened = true;
      try{
        if(/^https?:$/.test(location.protocol)){
          location.replace(location.pathname + "?v=" + Date.now());
          return;
        }
      }catch(e){}
      location.reload();
    }
    var jobs = [];
    try{
      if(window.caches && caches.keys){
        jobs.push(caches.keys().then(function(keys){
          return Promise.all(keys.filter(function(k){ return CACHE_RE.test(k); }).map(function(k){ return caches.delete(k); }));
        }).catch(function(){}));
      }
    }catch(e){}
    try{
      if(navigator.serviceWorker && navigator.serviceWorker.getRegistration){
        jobs.push(navigator.serviceWorker.getRegistration().then(function(reg){ return reg ? reg.update().catch(function(){}) : null; }).catch(function(){}));
      }
    }catch(e){}
    var safety = setTimeout(go, 2500);
    function done(){ clearTimeout(safety); setTimeout(go, 200); }
    if(jobs.length) Promise.all(jobs).then(done, done); else done();
  }

  /* ============================================================
     🔒 앱 잠금 — 학급일지와 같은 잠금 화면 · 스텔스 키패드 · 비상 번호 내부 허용
     ============================================================ */
  var appLockTimer = null, appLocked = false, appAwayAt = 0;
  /* ============================================================
     🔐 잠금 — 학급일지와 같은 방식(비밀번호·패턴·둘 다)
     · 잠금 비번·패턴·방식은 이 기기의 localStorage 에만 저장하고 드라이브 백업·시트로는 올리지 않아요
       (학급일지에서 쓴 Apps Script 서버도 보안상 pw·pattern·appLock·unlockMode 를 백업에서 스트립합니다)
     · 각 기기의 ⚙️ 설정에서 학급일지와 같은 비번·패턴으로 맞춰 두면 똑같이 열려요
     · 비상 번호 1004 는 여기 내부에서만 허용하고 화면·HTML에는 절대 쓰지 않아요
     ============================================================ */
  function hasPatternNow(){
    return !!(DB.settings.pattern && String(DB.settings.pattern).length >= 4);
  }
  function checkPinNow(v){
    v = String(v == null ? "" : v);
    return v === String(DB.settings.pw || "") || v === EMERGENCY_PW;
  }
  function checkPatternNow(code){
    code = String(code == null ? "" : code);
    return hasPatternNow() && code === String(DB.settings.pattern);
  }

  function updatePinDots(prefix, len){
    var box = $("#" + prefix + "PinDots");
    if(!box) return;
    var dots = box.querySelectorAll("i");
    for(var i = 0; i < dots.length; i++) dots[i].classList.toggle("on", i < len);
  }
  function setLockMode(prefix, mode){
    var patW = $("#" + prefix + "PatWrap"), pinW = $("#" + prefix + "PinWrap"), tabs = $("#" + prefix + "ModeTabs");
    var err = $("#" + prefix + "Err"); if(err) err.textContent = "";
    if(patW) patW.hidden = (mode !== "pattern");
    if(pinW) pinW.hidden = (mode !== "pin");
    if(tabs) tabs.querySelectorAll("[data-mode]").forEach(function(b){ b.classList.toggle("on", b.dataset.mode === mode); });
    var pe = $("#" + prefix + "PatEmpty"); if(pe) pe.hidden = hasPatternNow();
  }
  /* 학급일지와 같은 규칙 — unlockMode(pin/pattern/both) 에 따라 탭·입력 화면을 맞춰요 */
  function syncLockCard(prefix){
    var um = DB.settings.unlockMode || "both";
    var tabs = $("#" + prefix + "ModeTabs"); if(tabs) tabs.hidden = (um !== "both");
    if(um === "pattern") setLockMode(prefix, "pattern");
    else if(um === "pin") setLockMode(prefix, "pin");
    else setLockMode(prefix, hasPatternNow() ? "pattern" : "pin");
    if(prefix === "appLock" && $("#appLockSub")){
      $("#appLockSub").textContent = um === "pattern" ? "패턴으로 열 수 있어요" : (um === "pin" ? "비밀번호로 열 수 있어요" : "비밀번호나 패턴으로 열 수 있어요");
    }
  }
  function bindPatternPad(boxSel, lineSel, onDone){
    var box = $(boxSel), line = $(lineSel);
    if(!box || !line) return;
    var dots = Array.prototype.slice.call(box.querySelectorAll(".pat-dot"));
    var seq = [], drawing = false, resetTimer = 0;
    /* v1.1.0 r2 — 패턴판을 줄이면서(SVG viewBox 192) 선 좌표도 viewBox 기준으로 계산해
       점 가운데와 선이 늘 정확히 맞도록 viewBox 너비를 그대로 읽어요 */
    var svgEl = line.ownerSVGElement;
    var vb = (svgEl && svgEl.viewBox && svgEl.viewBox.baseVal && svgEl.viewBox.baseVal.width) || 192;
    function centerOf(idx){
      var br = box.getBoundingClientRect(), dr = dots[idx].getBoundingClientRect();
      if(!br.width || !br.height) return [0, 0];
      return [((dr.left + dr.width/2 - br.left) / br.width) * vb, ((dr.top + dr.height/2 - br.top) / br.height) * vb];
    }
    function redraw(px, py){
      dots.forEach(function(d, idx){ d.classList.toggle("on", seq.indexOf(idx) !== -1); });
      var pts = seq.map(function(idx){ var c = centerOf(idx); return c[0].toFixed(1) + "," + c[1].toFixed(1); });
      if(drawing && px != null && seq.length){
        var br = box.getBoundingClientRect();
        if(br.width && br.height) pts.push((((px - br.left) / br.width) * vb).toFixed(1) + "," + (((py - br.top) / br.height) * vb).toFixed(1));
      }
      line.setAttribute("points", pts.join(" "));
    }
    function hitDot(x, y){
      for(var i = 0; i < dots.length; i++){
        var r = dots[i].getBoundingClientRect();
        var cx = r.left + r.width/2, cy = r.top + r.height/2;
        /* 점 상자 40px 기준 24px 반경(지름 48px) — 한 손 엄지로 이어 그리기 편한 터치 판정 */
        var rad = Math.max(24, r.width * 0.56);
        if((x-cx)*(x-cx) + (y-cy)*(y-cy) <= rad*rad) return i;
      }
      return -1;
    }
    function reset(){ seq = []; drawing = false; dots.forEach(function(d){ d.classList.remove("on"); }); line.setAttribute("points", ""); }
    box.addEventListener("pointerdown", function(e){
      if(e.button != null && e.button !== 0) return;       /* 오른쪽·가운데 버튼은 무시 */
      e.preventDefault();
      if(resetTimer){ clearTimeout(resetTimer); resetTimer = 0; }   /* 직전 획의 지움 타이머가 새 획을 지우지 않게 */
      try{ box.setPointerCapture(e.pointerId); }catch(_){}
      drawing = true; seq = [];
      var h = hitDot(e.clientX, e.clientY);
      if(h !== -1) seq.push(h);
      redraw(e.clientX, e.clientY);
    });
    box.addEventListener("pointermove", function(e){
      if(!drawing) return;
      var h = hitDot(e.clientX, e.clientY);
      if(h !== -1 && seq.indexOf(h) === -1) seq.push(h);
      redraw(e.clientX, e.clientY);
    });
    function finish(){
      if(!drawing) return;
      drawing = false;
      var code = seq.join("");
      redraw();
      resetTimer = setTimeout(function(){ resetTimer = 0; reset(); }, 180);
      if(code.length >= 4) onDone(code);
    }
    box.addEventListener("pointerup", finish);
    box.addEventListener("pointercancel", finish);
    box.addEventListener("lostpointercapture", function(){ if(drawing) finish(); });
  }
  function onScreen(el){ return !!(el && el.offsetParent !== null); }
  function bindPinKeyboard(pad, inp, onOk, prefix, opts){
    opts = opts || {};
    if(!pad || !inp) return;
    document.addEventListener("keydown", function(e){
      if(!onScreen(pad)) return;
      if(opts.wrap && $(opts.wrap) && $(opts.wrap).hidden) return;
      if(e.isComposing) return;
      var k = e.key || "";
      if(k === "Escape"){ if(opts.esc){ e.preventDefault(); opts.esc(); } return; }
      if(e.target === inp) return;
      if(e.ctrlKey || e.metaKey || e.altKey) return;
      var ae = document.activeElement;
      if(ae && ae !== inp && ae.tagName === "TEXTAREA") return;
      if(ae && ae !== inp && ae.tagName === "INPUT" && ae.type !== "button" && ae.type !== "checkbox" && ae.type !== "radio") return;
      var d = null;
      if(/^[0-9]$/.test(k)) d = k;
      else if(/^Numpad[0-9]$/.test(e.code || "")) d = String((e.code || "").slice(-1));
      else if(e.keyCode >= 96 && e.keyCode <= 105) d = String(e.keyCode - 96);
      else if(e.keyCode >= 48 && e.keyCode <= 57) d = String(e.keyCode - 48);
      if(d != null){
        e.preventDefault();
        if(String(inp.value).length >= 8) return;
        inp.value = String(inp.value) + d;
        if(prefix) updatePinDots(prefix, inp.value.length);
        if(String(inp.value).length === 4) onOk();
        return;
      }
      if(k === "Backspace"){ e.preventDefault(); inp.value = String(inp.value).slice(0, -1); if(prefix) updatePinDots(prefix, inp.value.length); return; }
      if(k === "Delete"){ e.preventDefault(); inp.value = ""; if(prefix) updatePinDots(prefix, 0); return; }
      if(k === "Enter"){ e.preventDefault(); onOk(); }
    });
  }
  function bindKeypad(padSel, inputSel, onOk, prefix, opts){
    var pad = $(padSel), inp = $(inputSel);
    if(inp){
      inp.addEventListener("input", function(){
        var v = String(this.value || "").replace(/\D/g, "");
        if(this.value !== v) this.value = v;
        if(prefix) updatePinDots(prefix, v.length);
        if(v.length === 4) onOk();
      });
    }
    bindPinKeyboard(pad, inp, onOk, prefix, opts);
    if(!pad) return;
    pad.addEventListener("click", function(e){
      var b = e.target.closest("[data-key]");
      if(!b || !inp) return;
      var k = b.dataset.key;
      if(k === "ok"){ onOk(); return; }
      if(k === "clear"){ inp.value = ""; if(prefix) updatePinDots(prefix, 0); return; }
      if(k === "back"){ inp.value = String(inp.value).slice(0, -1); if(prefix) updatePinDots(prefix, inp.value.length); return; }
      if(String(inp.value).length >= 8) return;
      inp.value = String(inp.value) + k;
      if(prefix) updatePinDots(prefix, inp.value.length);
      if(String(inp.value).length === 4) onOk();
    });
  }
  function appLockClassShort(raw){
    var s = String(raw == null ? (DB.className || "") : raw).trim();
    var g = null, c = null;
    var mg = /(\d+)\s*학년/.exec(s), mc = /(\d+)\s*반/.exec(s);
    if(mg) g = mg[1];
    if(mc) c = mc[1];
    if(g == null || c == null){ var ms = /(\d+)\s*[-·.]\s*(\d+)/.exec(s); if(ms){ if(g == null) g = ms[1]; if(c == null) c = ms[2]; } }
    if(g && c) return g + "-" + c;
    if(g) return g + "학년";
    if(c) return c + "반";
    return "6-2";
  }
  function renderAppLockClass(){
    var short = appLockClassShort();
    ["appLockLogoTile","appLockBoardTitle","appLockBookTitle"].forEach(function(id){ var el = document.getElementById(id); if(el) el.textContent = short; });
    var sub = document.getElementById("appLockBrandSub");
    if(sub){ var y = acadYearBase(); sub.textContent = (y ? y + "학년도 · " : "") + "선생님의 교무수첩"; }
    if($("#appLockClassTitle")) $("#appLockClassTitle").textContent = (DB.className || "우리 반") + " 학급일지";
  }
  function showAppLock(){
    var ov = $("#appLock"); if(!ov) return;
    appLocked = true;
    clearTimeout(appLockTimer);
    ov.hidden = false;
    try{
      var ae = document.activeElement;
      if(ae && ae.blur && ae !== document.body) ae.blur();
      renderAppLockClass();
      if($("#appLockPw")) $("#appLockPw").value = "";
      updatePinDots("appLock", 0);
      if($("#appLockErr")) $("#appLockErr").textContent = "";
      syncLockCard("appLock");
    }catch(e){}
    document.body.classList.add("app-locked");
  }
  function unlockApp(pw, isPattern){
    var ok = isPattern ? checkPatternNow(pw) : checkPinNow(pw);
    if(!ok){
      if($("#appLockErr")) $("#appLockErr").textContent = isPattern ? "패턴이 맞지 않아요" : "비밀번호가 맞지 않아요";
      if(!isPattern && $("#appLockPw")){ $("#appLockPw").value = ""; updatePinDots("appLock", 0); }
      return;
    }
    appLocked = false;
    if($("#appLockErr")) $("#appLockErr").textContent = "";
    if($("#appLockPw")){ $("#appLockPw").value = ""; updatePinDots("appLock", 0); }
    $("#appLock").hidden = true;
    document.body.classList.remove("app-locked");
    scheduleAppLock();
    try{ cloudSyncOnWake(); }catch(e){}     /* 잠금을 풀자마자 최신 기록 맞추기 */
  }
  function scheduleAppLock(){
    clearTimeout(appLockTimer);
    if(!DB.settings.appLock) return;
    appLockTimer = setTimeout(function(){ if(DB.settings.appLock) showAppLock(); }, (DB.settings.lockMin || 5) * 60000);
  }

  /* ============================================================
     renderAll · 이벤트 연결 · 시작
     ============================================================ */
  function renderAll(){
    renderHeader();
    renderSyncBadge();
    try{ cnSnipsPaint(); }catch(e){}
    renderAtt();
    renderCounselForm();
    renderCounselList();
    renderTodo();
    renderPhrases();
    renderStudents();
    renderCreds();
  }

  function bindAll(){
    /* 탭 */
    $$(".bnav-btn").forEach(function(b){ b.addEventListener("click", function(){ showTab(b.dataset.go); }); });

    /* 헤더 */
    $("#btnLock").addEventListener("click", function(){ showAppLock(); });
    $("#btnSettings").addEventListener("click", function(){ openSettings("theme"); });

    /* --- 출결 --- */
    /* v1.1.0 r3 — 요약 배너의 출결·서류 줄을 누르면 아래 ‘오늘 출결 내역’ 카드로 부드럽게 스크롤 */
    $$("#sumBanner [data-sum-scroll]").forEach(function(b){
      b.addEventListener("click", function(){
        var host = $("#attDailyCard") || $("#attTodayRows");
        if(!host) return;
        try{ host.scrollIntoView({ behavior:"smooth", block:"start" }); }catch(e){ host.scrollIntoView(); }
      });
    });
    $("#btnAttAdd").addEventListener("click", function(){ openWizard({}); });
    $("#btnAttAll").addEventListener("click", function(){ renderAttAll(); openSheet("attAllSheet"); });
    $("#attTodayRows").addEventListener("click", function(e){
      var d = e.target.closest("[data-doctog]"); if(d){ var p = d.dataset.doctog.split("|"); toggleDoc(p[0], Number(p[1]), p[2]); }
    });
    $("#attAllList").addEventListener("click", function(e){
      var d = e.target.closest("[data-doctog]");
      if(d){ var p = d.dataset.doctog.split("|"); toggleDoc(p[0], Number(p[1]), p[2]); return; }
      var ed = e.target.closest("[data-attedit]");
      if(ed){ var ep = ed.dataset.attedit.split("|"); closeSheet("attAllSheet"); openWizard({ editing:true, srcKey:ep[0], no:Number(ep[1]) }); return; }
      var dl = e.target.closest("[data-attdel]");
      if(dl){
        var q = dl.dataset.attdel.split("|"), key = q[0], no = Number(q[1]);
        var raw = attMap(key).get(no); if(!raw) return;
        askConfirm("출결 기록 삭제", mdLabel(key) + " · " + nameWithNo(no) + " (" + attKindText(raw) + ") 기록을 지워요.", function(){
          removeAttRaw(key, no); save(); renderAtt(); renderAttAll(); toast("출결 기록을 지웠어요");
        }, "지우기");
      }
    });
    /* 문구 복사 공통 (data-hitok / data-evopen / data-evmsg / data-evkind) */
    document.addEventListener("click", function(e){
      var tk = e.target.closest("[data-evkind]");
      if(tk){ eventMsgKind = tk.dataset.evkind === "marriage" ? "marriage" : "bereavement"; renderEventMsgSheet(); return; }
      var ev = e.target.closest("[data-evmsg]");
      if(ev){ var ep = String(ev.dataset.evmsg).split("|"); copyEventMsg(ep[0], Number(ep[1]), ep[2]); return; }
      var evb = e.target.closest("[data-evopen]");
      if(evb){ var eo = String(evb.dataset.evopen).split("|"); var rawE = attMap(eo[0]).get(Number(eo[1])); if(rawE) copyEventMsg(eo[0], Number(eo[1]), eventGuideKind(rawE)); return; }
      var inf = e.target.closest("[data-infmsg]");
      if(inf){ var ip = String(inf.dataset.infmsg).split("|"); copyInfectMsg(ip[0], Number(ip[1])); return; }
      var infb = e.target.closest("[data-infopen]");
      if(infb){ var io = String(infb.dataset.infopen).split("|"); copyInfectMsg(io[0], Number(io[1])); return; }
      var b = e.target.closest("[data-hitok]");
      if(!b) return;
      var p = String(b.dataset.hitok).split("|"); copyFieldHiTalk(p[0], Number(p[1]));
    });

    /* --- 위저드 --- */
    $("#wzSheet").addEventListener("click", function(e){
      var del = e.target.closest("[data-wzdel]");
      if(del){ wz.nos = wz.nos.filter(function(n){ return Number(n) !== Number(del.dataset.wzdel); }); renderWzStudents(); return; }
      if(e.target.closest("#wzAddStu")){ openPicker({ multi:true, selected: wz.nos, title:"학생 고르기 (여러 명)", onPick:function(nos){ wz.nos = nos.slice(); renderWzStudents(); } }); return; }
      /* r4 — 사유 칩 ⚙️ 편집: × 삭제 · + 추가 */
      var rd = e.target.closest("[data-wzrdel]");
      if(rd){ e.stopPropagation(); removeFreqReason(rd.dataset.wzrdel); return; }
      if(e.target.closest("#wzReasonEdit")){
        wz.editMode = !wz.editMode;
        renderWizard();
        if(wz.editMode && $("#wzAddInput")) setTimeout(function(){ $("#wzAddInput").focus(); }, 40);
        return;
      }
      if(e.target.closest("#wzAddBtn")){ addFreqReason(); return; }
      var sb = e.target.closest("[data-wzsub]");
      if(sb){ wz.sub = sb.dataset.wzsub; wz.reason = ""; wz.reasonCustom = ""; wz.editMode = false; renderWizard(); return; }
      var rb = e.target.closest("[data-wzreason]");
      if(rb){ wz.reason = (wz.reason === rb.dataset.wzreason) ? "" : rb.dataset.wzreason; wz.reasonCustom = ""; renderWizard(); return; }
      var fk = e.target.closest("[data-fk]");
      if(fk){ wz.fieldKind = fk.dataset.fk; renderWizard(); return; }
      var st = e.target.closest("#wzStatus [data-s]");
      if(st && st.dataset.s !== wz.status){ wz.status = st.dataset.s; wz.sub = ""; wz.reason = ""; wz.reasonCustom = ""; wz.editMode = false; renderWizard(); return; }
    });
    $("#wzReasonChips").addEventListener("keydown", function(e){
      if(e.key !== "Enter" && e.key !== " ") return;
      var rb = e.target.closest("[data-wzreason]"); if(!rb) return;
      e.preventDefault();
      wz.reason = (wz.reason === rb.dataset.wzreason) ? "" : rb.dataset.wzreason;
      wz.reasonCustom = "";
      renderWizard();
    });
    $("#wzAddInput").addEventListener("keydown", function(e){
      if(e.key === "Enter"){ e.preventDefault(); addFreqReason(); }
    });
    $("#wzReasonCustom").addEventListener("input", function(){
      wz.reasonCustom = this.value;
      if(this.value.trim()){
        wz.reason = "";
        $$("#wzReasonChips .wz-chip.on").forEach(function(el){ el.classList.remove("on"); el.setAttribute("aria-pressed", "false"); });
      }
    });
    $("#wzTime").addEventListener("input", function(){ wz.time = this.value; });
    $("#wzDate").addEventListener("change", function(){ wz.date = this.value || TODAY_ISO; if(!wz.end || wz.end < wz.date) wz.end = wz.date; if(wz.status === "field"){ wz.fStart = wz.date; if(wz.fEnd < wz.fStart) wz.fEnd = wz.fStart; } renderWizard(); });
    $("#wzEnd").addEventListener("change", function(){ wz.end = this.value || wz.date; renderWizard(); });
    $("#wzMulti").addEventListener("change", function(){ wz.multi = this.checked; if(wz.multi && (!wz.end || wz.end < wz.date)) wz.end = wz.date; renderWizard(); });
    $("#wzFStart").addEventListener("change", function(){ wz.fStart = this.value || TODAY_ISO; if(wz.fEnd < wz.fStart) wz.fEnd = wz.fStart; renderWizard(); });
    $("#wzFEnd").addEventListener("change", function(){ wz.fEnd = this.value || wz.fStart; if(wz.fEnd < wz.fStart) wz.fEnd = wz.fStart; renderWizard(); });
    $("#wzFDest").addEventListener("input", function(){ wz.fieldDest = this.value; });
    $("#wzSave").addEventListener("click", wzRegister);

    /* --- 상담 --- */
    $("#cnPick").addEventListener("click", function(){ openPicker({ title:"상담할 학생", selected: cn.no != null ? [cn.no] : [], onPick:function(no){ cnSetNo(no); } }); });
    $("#cnTargetSeg").addEventListener("click", function(e){
      var b = e.target.closest("[data-target]"); if(!b) return;
      cn.target = b.dataset.target === "student" ? "student" : "parent";
      renderCounselForm();
      growAllQuads();
    });
    $("#cnMethodSeg").addEventListener("click", function(e){
      var b = e.target.closest("[data-method]"); if(!b) return;
      cn.method = b.dataset.method; renderCounselForm();
    });
    $("#cnTopics").addEventListener("click", function(e){
      if(e.target.closest("[data-topic-more]")){ renderTopicAll(); openSheet("topicSheet"); return; }
      var b = e.target.closest("[data-topic]"); if(!b) return;
      cn.topic = (cn.topic === b.dataset.topic) ? "" : b.dataset.topic;
      renderCnTopics();
    });
    $("#topicAll").addEventListener("click", function(e){
      var b = e.target.closest("[data-topic-pick]"); if(!b) return;
      cn.topic = b.dataset.topicPick; closeSheet("topicSheet"); renderCnTopics();
    });
    $$("#cnQuad textarea").forEach(function(ta){ ta.addEventListener("input", function(){ growTA(this); }); });
    $("#cnQuad").addEventListener("click", function(e){
      var sn = e.target.closest ? e.target.closest(".snip") : null;
      if(!sn) return;
      e.preventDefault();
      cnAppendSnip(Number(sn.getAttribute("data-cnsnip")), sn.getAttribute("data-text"));
    });
    /* v1.1.0 r2 — 상담 빠른체크 편집 팝업 */
    if($("#cnChipEdit")) $("#cnChipEdit").addEventListener("click", cnChipEditOpen);
    if($("#cnChipBody")){
      $("#cnChipBody").addEventListener("click", function(e){
        var d = e.target.closest("[data-cnchipdel]");
        if(d){ var p = d.getAttribute("data-cnchipdel").split("|"); cnChipDel(Number(p[0]), Number(p[1])); return; }
        var a = e.target.closest("[data-cnchipadd]");
        if(a){ cnChipAdd(Number(a.getAttribute("data-cnchipadd"))); return; }
      });
      $("#cnChipBody").addEventListener("keydown", function(e){
        if(e.key !== "Enter") return;
        var inp = e.target.closest("[data-cnchipin]"); if(!inp) return;
        e.preventDefault();
        cnChipAdd(Number(inp.getAttribute("data-cnchipin")));
      });
    }
    if($("#cnChipRestore")) $("#cnChipRestore").addEventListener("click", function(){
      askConfirm("빠른체크 기본값 복원", "상담 4칸 빠른체크를 처음 기본 문구로 되돌려요. 지금 바꾼 문구는 사라져요.", function(){ cnChipRestoreDefaults(); }, "복원", "↩️");
    });
    $("#cnSave").addEventListener("click", saveCounsel);
    $("#cnCancel").addEventListener("click", function(){ if(cn.editId != null) toast("수정을 취소했어요"); resetCounselForm(); });
    $("#btnCnMore").addEventListener("click", function(){ $("#cnAllSearch").value = ""; renderCnAll(); openSheet("cnAllSheet"); });
    $("#cnAllSearch").addEventListener("input", renderCnAll);
    $("#cnRecentList").addEventListener("click", function(e){ var b = e.target.closest("[data-cn-id]"); if(b) openCnDetail(b.dataset.cnId); });
    $("#cnAllList").addEventListener("click", function(e){ var b = e.target.closest("[data-cn-id]"); if(b) openCnDetail(b.dataset.cnId); });
    $("#cdClose").addEventListener("click", function(){ closeSheet("cnDetailSheet"); });
    $("#cdEdit").addEventListener("click", function(){
      var r = (DB.counsel || []).filter(function(x){ return String(x.id) === String(cdOpenId); })[0]; if(!r) return;
      closeSheet("cnDetailSheet");
      cn.editId = r.id; cn.no = Number(r.no) || null; cn.target = targetOfCounsel(r); cn.method = counselMethodOfCn(r); cn.topic = r.topic || "";
      var pv = counselPartsVal(r);
      $$("#cnQuad textarea").forEach(function(ta){ ta.value = pv[CN_KEYS[Number(ta.dataset.k)]] || ""; });
      $("#cnFollow").checked = isFollow(r);
      showTab("counsel"); renderCounselForm(); growAllQuads();
      toast("상담 내용을 불러왔어요 · 고친 뒤 저장을 누르세요");
    });
    $("#cdDel").addEventListener("click", function(){
      var r = (DB.counsel || []).filter(function(x){ return String(x.id) === String(cdOpenId); })[0]; if(!r) return;
      askConfirm("상담 기록 삭제", (Number(r.no) ? nameWithNo(r.no) + " · " : "") + (counselISO(r) ? mdLabel(counselISO(r)) + " " : "") + "상담 기록을 지워요.", function(){
        DB.counsel = (DB.counsel || []).filter(function(x){ return String(x.id) !== String(r.id); });
        if(String(cn.editId) === String(r.id)) resetCounselForm();
        save(); closeSheet("cnDetailSheet"); renderCounselList(); toast("상담 기록을 지웠어요");
      }, "지우기");
    });

    /* --- 할일 · 메모 --- */
    $("#todoPrev").addEventListener("click", function(){ setTodoDate(addDaysISO(todoDateISO, -1)); });
    $("#todoNext").addEventListener("click", function(){ setTodoDate(addDaysISO(todoDateISO, 1)); });
    $("#todoTodayBtn").addEventListener("click", function(){ setTodoDate(TODAY_ISO); });
    $("#todoList").addEventListener("click", function(e){
      var del = e.target.closest("[data-tododel]");
      if(del){
        e.stopPropagation();
        var i = Number(del.dataset.tododel);
        var tasks = todoTasks(); var it = tasks[i]; if(!it) return;
        askConfirm("할 일 삭제", "‘" + String(it.t || "").slice(0, 40) + "’을(를) 지워요.", function(){
          var arr = todoTasks(); arr.splice(i, 1); save(); renderTodo(); toast("할 일을 지웠어요");
        }, "지우기");
        return;
      }
      var li = e.target.closest("[data-todo]"); if(!li) return;
      var idx = Number(li.dataset.todo);
      var arr = todoTasks(); if(!arr[idx]) return;
      arr[idx].done = !arr[idx].done;
      save(); renderTodo();
    });
    $("#todoForm").addEventListener("submit", function(e){
      e.preventDefault();
      var inp = $("#todoInput"); var v = String(inp.value || "").trim();
      if(!v){ inp.focus(); return; }
      var sp = splitTodoInput(v);
      if(!sp.t){ inp.focus(); return; }
      ensureTodoDay().tasks.push({ t: sp.t, tm: sp.tm, done: false });
      save(); inp.value = ""; renderTodo();
      toast(todoDateISO === TODAY_ISO ? "할 일을 더했어요" : (todoRelLabel(todoDateISO) + " 할 일을 더했어요"));
    });

    /* --- 조회 · 문구 --- */
    $("#btnPhAdd").addEventListener("click", function(){ openPhraseEdit(""); });
    $("#phList").addEventListener("click", function(e){
      var cp = e.target.closest("[data-ph-copy]");
      if(cp){
        var id = cp.dataset.phCopy;
        if(id === "__field__"){ var lf = latestFieldRec(); if(!lf){ toast("체험학습 기록을 먼저 등록하면 승인 문구가 만들어져요"); return; } copyFieldHiTalk(lf.iso, lf.no); return; }
        if(id === "__infect__"){ var li = latestInfectRec(); if(!li){ toast("법정전염병(인정) 기록을 먼저 등록하면 안내 문구가 만들어져요"); return; } copyInfectMsg(li.iso, li.no); return; }
        if(id === "__event__" || id === "__event_ber__" || id === "__event_mar__"){
          var le = latestEventRec(); if(!le){ toast("경조사 기록을 먼저 등록하면 안내 문구가 만들어져요"); return; }
          var evk = id === "__event_mar__" ? "marriage" : (id === "__event_ber__" ? "bereavement" : eventGuideKind(le.rec));
          copyEventMsg(le.iso, le.no, evk); return;
        }
        copyTemplate(id); return;
      }
      var vw = e.target.closest("[data-ph-view]");
      if(vw){
        var vid = vw.dataset.phView;
        if(vid === "__field__"){ var lf2 = latestFieldRec(); if(!lf2){ toast("체험학습 기록을 먼저 등록하면 승인 문구가 만들어져요"); return; } openFieldMsgSheet([{ no:lf2.no, iso:lf2.iso }]); return; }
        if(vid === "__infect__"){ var li2 = latestInfectRec(); if(!li2){ toast("법정전염병(인정) 기록을 먼저 등록하면 안내 문구가 만들어져요"); return; } openInfectMsgSheet([{ no:li2.no, iso:li2.iso }]); return; }
        if(vid === "__event__" || vid === "__event_ber__" || vid === "__event_mar__"){
          var le2 = latestEventRec(); if(!le2){ toast("경조사 기록을 먼저 등록하면 안내 문구가 만들어져요"); return; }
          var evk2 = vid === "__event_mar__" ? "marriage" : (vid === "__event_ber__" ? "bereavement" : eventGuideKind(le2.rec));
          openEventMsgSheet([{ no:le2.no, iso:le2.iso }], evk2); return;
        }
        openPhraseEdit(vid);
      }
    });
    $("#phTitleIn").addEventListener("input", updatePhPreview);
    $("#phBodyIn").addEventListener("input", updatePhPreview);
    $("#phFootSave").addEventListener("click", savePhrase);
    $("#phFootCancel").addEventListener("click", function(){ closeSheet("phraseSheet"); });
    $("#phFootDel").addEventListener("click", deletePhrase);
    $("#phNamePick").addEventListener("click", function(){
      openPicker({ title:"이름 넣을 학생", selected: phNameNo != null ? [phNameNo] : [], onPick:function(no){ phNameNo = Number(no); renderPhNameRow(); updatePhPreview(); if(!$("#phraseSheet").hidden) updatePhPreview(); } });
    });
    $("#stuSearch").addEventListener("input", function(){ stuQuery = this.value; renderStudents(); });
    $("#stuChips").addEventListener("click", function(e){ var b = e.target.closest("[data-stu]"); if(!b) return; lookNo = Number(b.dataset.stu); renderStudents(); });
    $("#stuPanelWrap").addEventListener("click", function(e){
      var cp = e.target.closest("[data-copyphone]");
      if(cp){ copyTextWithToast(cp.dataset.copyphone, "연락처를 복사했어요", "복사하지 못했어요"); return; }
      if(e.target.closest("[data-opencsv]")){ renderCsvStatus(); openSheet("csvSheet"); }
    });
    $("#btnCsv").addEventListener("click", function(){ renderCsvStatus(); openSheet("csvSheet"); });
    $("#csvFile").addEventListener("change", function(){
      var f = this.files && this.files[0]; if(!f) return;
      var fr = new FileReader();
      fr.onload = function(){
        var res = importCSVText(String(fr.result || ""));
        if(!res.ok){ $("#csvStatus").textContent = "⚠️ " + res.msg; toast(res.msg); return; }
        $("#csvStatus").textContent = "✓ " + res.n + "명을 이 폰에 불러왔어요" + (res.skipped ? " (" + res.skipped + "줄 건너뜀)" : "") + " · 드라이브에는 올리지 않아요";
        renderStudents();
        toast("✓ " + res.n + "명 불러왔어요 · 이 폰에만 저장돼요");
      };
      fr.readAsText(f, "utf-8");
      this.value = "";
    });
    $("#csvSample").addEventListener("click", downloadSampleCSV);
    $("#csvClear").addEventListener("click", function(){
      askConfirm("이 폰의 학생 명단 지우기", "CSV로 불러온 하교·알레르기·연락처를 이 폰에서 지워요. (드라이브 백업과는 상관없어요)", function(){
        try{ localStorage.removeItem(LOCAL_STU_KEY); }catch(e){}
        renderStudents(); renderCsvStatus(); toast("이 폰의 명단을 지웠어요");
      }, "지우기");
    });
    $("#btnCredAdd").addEventListener("click", function(){ openCredSheet("school", null); });
    $("#credCatSeg").addEventListener("click", function(e){ var b = e.target.closest("[data-cat]"); if(!b) return; credEdit.cat = b.dataset.cat === "room" ? "room" : "school"; $$("#credCatSeg button").forEach(function(x){ x.classList.toggle("on", x.dataset.cat === credEdit.cat); }); });
    $("#credList").addEventListener("click", function(e){
      var eye = e.target.closest("[data-cred-eye]");
      if(eye){ var p = eye.dataset.credEye.split("|"); var c = credFind(p[0], p[1]); if(!c) return; var k = credKey(p[0], c); pwShown[k] = !pwShown[k]; renderCreds(); return; }
      var cp = e.target.closest("[data-cred-copy]");
      if(cp){ var q = cp.dataset.credCopy.split("|"); var c2 = credFind(q[0], q[1]); if(!c2 || !c2.pw){ toast("복사할 비밀번호가 없어요"); return; } copyTextWithToast(c2.pw, "비밀번호를 복사했어요", "복사하지 못했어요"); return; }
      var ed = e.target.closest("[data-cred-edit]");
      if(ed){ var r = ed.dataset.credEdit.split("|"); openCredSheet(r[0], r[1]); }
    });
    $("#credSave").addEventListener("click", saveCred);
    $("#credCancel").addEventListener("click", function(){ closeSheet("credSheet"); });
    $("#credDel").addEventListener("click", deleteCred);

    /* --- 학생 고르기 --- */
    $("#pickList").addEventListener("click", function(e){
      var b = e.target.closest("[data-pick]"); if(!b) return;
      var no = Number(b.dataset.pick);
      if(pick.mode === "multi"){
        var i = pick.sel.indexOf(no);
        if(i >= 0) pick.sel.splice(i, 1); else pick.sel.push(no);
        renderPickList($("#pickSearch").value);
      } else {
        closeSheet("pickSheet");
        var cb = pick.cb; pick.cb = null; if(cb) cb(no);
      }
    });
    $("#pickSearch").addEventListener("input", function(){ renderPickList(this.value); });
    $("#pickOk").addEventListener("click", function(){ closeSheet("pickSheet"); var cb = pick.cb; pick.cb = null; if(cb) cb(pick.sel.slice()); });

    /* --- 시트 닫기 공통 (배경 · ✕ · 취소) --- */
    document.addEventListener("click", function(e){
      var c = e.target.closest("[data-close]");
      if(c) closeSheet(c.dataset.close);
    });

    /* --- 확인창 --- */
    $("#cfCancel").addEventListener("click", function(){ confirmCb = null; closeSheet("confirmSheet"); });
    $("#cfOk").addEventListener("click", function(){ var cb = confirmCb; confirmCb = null; closeSheet("confirmSheet"); if(cb) cb(); });

    /* --- 설정 --- */
    $("#stTabs").addEventListener("click", function(e){ var b = e.target.closest("[data-pane]"); if(b) showSettingsPane(b.dataset.pane); });
    $("#themeGrid").addEventListener("click", function(e){
      var b = e.target.closest("[data-theme-pick]"); if(!b) return;
      applyTheme(b.dataset.themePick);
      toast("🎨 " + themeDef(b.dataset.themePick).label + " 톤으로 바꿨어요");
    });
    $("#nightToggle").addEventListener("change", toggleNight);
    $("#stClassNameSave").addEventListener("click", function(){
      var v = String($("#stClassName").value || "").trim();
      if(!v){ toast("학급 이름을 적어 주세요"); return; }
      DB.className = v; save(); renderHeader(); renderAppLockClass(); toast("학급 이름을 저장했어요");
    });
    $("#stLockPwSave").addEventListener("click", function(){
      var v = String($("#stLockPw").value || "").trim();
      if(!/^\d{4}$/.test(v)){ toast("잠금 비번은 숫자 4자리로 정해 주세요"); return; }
      DB.settings.pw = v; save(); $("#stLockPw").value = "";
      try{ syncLockCard("appLock"); }catch(e){}
      toast("잠금 비번을 바꿨어요");
    });
    if($("#stUnlockSeg")) $("#stUnlockSeg").addEventListener("click", function(e){
      var b = e.target.closest("[data-mode]"); if(!b) return;
      var m = b.dataset.mode;
      if(m === "pattern" && !hasPatternNow()){ toast("먼저 패턴을 그려서 등록해 주세요"); openPatSetup(); return; }
      DB.settings.unlockMode = m;
      save(); renderLockSettings();
      try{ syncLockCard("appLock"); }catch(e){}
      toast("잠금 해제 방식을 바꿨어요");
    });
    if($("#stPatBtn")) $("#stPatBtn").addEventListener("click", openPatSetup);
    var patFirst = "";
    function openPatSetup(){
      patFirst = "";
      if($("#patStep")) $("#patStep").textContent = "원하는 패턴을 그려 주세요 (점 4개 이상)";
      if($("#patErr")) $("#patErr").textContent = "";
      openSheet("patSheet");
    }
    bindPatternPad("#patBox", "#patLine", function(code){
      if(!patFirst){
        patFirst = code;
        if($("#patStep")) $("#patStep").textContent = "확인용으로 한 번 더 그려 주세요";
        if($("#patErr")) $("#patErr").textContent = "";
      }else if(patFirst === code){
        DB.settings.pattern = code;
        save(); renderLockSettings();
        closeSheet("patSheet");
        try{ syncLockCard("appLock"); }catch(e){}
        toast("패턴을 저장했어요!");
      }else{
        patFirst = "";
        if($("#patStep")) $("#patStep").textContent = "원하는 패턴을 그려 주세요 (점 4개 이상)";
        if($("#patErr")) $("#patErr").textContent = "처음 패턴과 달라요. 다시 그려 주세요";
      }
    });
    $("#stAppUrlSave").addEventListener("click", function(){
      var v = String($("#stAppUrl").value || "").trim();
      if(v && !/^https:\/\//.test(v)){ toast("웹앱 주소는 https:// 로 시작해야 해요"); return; }
      DB.meta.appUrl = v; save({ noSync:true }); renderSyncBadge(); renderSyncStatus();
      toast(v ? "웹앱 주소를 저장했어요" : "웹앱 주소를 비웠어요");
    });
    $("#stSyncLogin").addEventListener("click", syncLogin);
    $("#stSyncLogout").addEventListener("click", syncLogout);
    $("#stPull").addEventListener("click", function(){
      if(!isSyncReady()){ toast("웹앱 주소와 교사 암호로 먼저 로그인해 주세요"); return; }
      pullCloudState(false, { force:true });
    });
    $("#stPush").addEventListener("click", function(){
      if(!sheetUrl() || !syncToken()){ toast("웹앱 주소와 교사 암호로 먼저 로그인해 주세요"); return; }
      if(DB.mode !== "mine"){ toast("예시 학급은 올리지 않아요 · 먼저 내 학급으로 불러와 주세요"); return; }
      pushCloudState(false);
    });
    $("#stExport").addEventListener("click", exportJSON);
    $("#stImportFile").addEventListener("change", function(){
      var f = this.files && this.files[0]; if(!f) return;
      var fr = new FileReader();
      fr.onload = function(){
        var obj = null;
        try{ obj = JSON.parse(String(fr.result || "")); }catch(e){ obj = null; }
        if(!obj){ toast("JSON 파일을 읽지 못했어요"); return; }
        askConfirm("백업 가져오기", "‘" + f.name + "’ 백업을 이 폰의 기록과 합칠까요?", function(){ importOBJ(obj); }, "가져오기", "📥");
      };
      fr.readAsText(f, "utf-8");
      this.value = "";
    });
    $("#stResetDemo").addEventListener("click", function(){
      askConfirm("예시 학급으로 되돌리기", "이 폰의 기록을 지우고 예시 학급으로 되돌려요. (드라이브 백업은 그대로예요)", function(){
        try{ localStorage.removeItem(STORE_KEY); localStorage.removeItem(LOCAL_STU_KEY); localStorage.removeItem(UI_KEY); }catch(e){}
        location.reload();
      }, "되돌리기", "🎈");
    });
    $("#btnWebReload").addEventListener("click", reloadWebApp);
  }

  function initLock(){
    bindKeypad("#appLockKeypad", "#appLockPw", function(){ unlockApp($("#appLockPw").value, false); }, "appLock", { wrap:"#appLockPinWrap" });
    bindPatternPad("#appLockPatBox", "#appLockPatLine", function(code){ unlockApp(code, true); });
    var ltabs = $("#appLockModeTabs");
    if(ltabs) ltabs.addEventListener("click", function(e){
      var b = e.target.closest("[data-mode]"); if(!b) return;
      setLockMode("appLock", b.dataset.mode);
    });
    document.addEventListener("visibilitychange", function(){
      if(document.hidden){ appAwayAt = Date.now(); return; }
      if(!appAwayAt) return;
      var away = Date.now() - appAwayAt; appAwayAt = 0;
      if(!DB.settings.appLock || appLocked) return;
      if(away >= 30000) showAppLock(); else scheduleAppLock();
    });
    window.addEventListener("pagehide", flushCloudNow);
    /* 다른 앱에서 돌아오거나 화면을 켜거나 인터넷이 다시 될 때 — 바로 한 번 맞춰요 */
    document.addEventListener("visibilitychange", function(){ if(document.hidden) flushCloudNow(); else cloudSyncOnWake(); });
    window.addEventListener("focus", cloudSyncOnWake);
    window.addEventListener("online", cloudSyncOnWake);
    if(DB.settings.appLock !== false) showAppLock();
  }

  function registerSW(){
    try{
      if("serviceWorker" in navigator && /^https?:$/.test(location.protocol)){
        navigator.serviceWorker.register("./sw.js").catch(function(){});
      }
    }catch(e){}
  }

  /* 테스트·점검용 공개 훅 (화면에는 영향 없음 · 비밀 값은 넣지 않아요) */
  window.__classlogMini = {
    get db(){ return DB; },
    get tab(){ return currentTab; },
    get lastCopied(){ return lastCopied; },
    get locked(){ return appLocked; },
    THEMES: THEMES,
    themeDef: themeDef,
    attCounts: attCounts,
    attEntries: attEntriesForDate,
    attEffRows: allAttendanceEff,
    attPeriod: attPeriodOf,
    mergeAtt: mergeAttList,
    dedupePeriods: dedupeAttPeriods,
    fieldHiTalkText: fieldHiTalkText,
    eventHiTalkText: eventHiTalkText,
    infectHiTalkText: infectHiTalkText,
    isInfectGuide: isInfectGuide,
    infectDiseaseName: infectDiseaseName,
    infectRunSpan: infectRunSpan,
    latestInfectRec: latestInfectRec,
    normSub: normSubName,
    legalSub: isLegalInfectSub,
    noticeWithName: noticeWithName,
    pushCloudState: pushCloudState,
    pullCloudState: pullCloudState,
    cloudPollOnce: cloudPollOnce,
    cloudPushSoon: cloudPushSoon,
    cloudSyncOnWake: cloudSyncOnWake,
    stuMatches: stuMatchesQuery, hangulChosung: hangulChosung, cnAppendSnip: cnAppendSnip,
    cnSnipList: cnSnipList, cnChipEditOpen: cnChipEditOpen, cnChipRestoreDefaults: cnChipRestoreDefaults,
    todoDate: function(){ return todoDateISO; },
    cloudState: function(){ return { dirty:cloudDirty, busy:cloudBusy, pollBusy:cloudPollBusy, fp:lastRemoteFp, pending:!!pendingRemote, pushTimer:!!cloudPushTimer }; },
    isUserEditing: isUserEditing,
    hasPatternNow: hasPatternNow,
    checkPinNow: checkPinNow,
    checkPatternNow: checkPatternNow,
    openPatSetup: function(){ try{ $("#stPatBtn").click(); }catch(e){} },
    // 테스트에서 만든 응답으로 병합 로직만 확인할 때
    _mergeDB: mergeDB
  };

  function init(){
    DB = loadDB();
    BOOT_RECORDS = localRecordCount();
    /* 예시 학급이면 첫 실행에 기기에 저장해 둬요(새로고침해도 같은 예시) */
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(DB)); }catch(e){}
    if(DB.mode === "mine" && DB.settings.theme) applyTheme(DB.settings.theme, { noSave:true });
    else applyTheme(DB.settings.theme, { noSave:true });
    /* 상담 기본 학생: 명단 첫 학생 */
    if((DB.students || []).length){ cn.no = DB.students.slice().sort(function(a, b){ return a.no - b.no; })[0].no; }
    renderAll();
    bindAll();
    showTab(uiReadTab(), { noSave:true });
    initLock();
    registerSW();
    if(sheetUrl() && syncToken()) setTimeout(function(){ pullCloudState(true); }, 350);
    /* 2026-12-28 — 열려 있는 동안 12초마다 최신 백업 확인(새로고침 없이 자동 반영) */
    setInterval(function(){ if(!document.hidden){ cloudPollOnce(false); renderSyncBadge(); } }, CLOUD_POLL_MS);
    /* 자정이 지나면 오늘 날짜로 다시 */
    setInterval(function(){ if(iso(new Date()) !== TODAY_ISO) location.reload(); }, 60000);
  }

  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
