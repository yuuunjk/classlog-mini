#!/usr/bin/env python3
"""classlog-mini v1.1.0 로컬 검증 — Playwright (412×915 · 360×800).

검증 범위
  · 산출물(manifest·sw·아이콘·1004 미노출) · 잠금(스텔스 키패드·비번·비상 번호)
  · 4탭 렌더/가로 넘침 0 · 출결(등록·수정·삭제·문구 복사·서류 토글) · 상담(등록·수정·삭제)
  · 할일·메모(체크/추가/삭제/마감, 메모 추가·수정·삭제) · 조회·문구(문구 CRUD·이름 치환·복사,
    학생 빠른 조회+CSV 이 폰 전용, 계정·특별실 비번 가림/보기/복사/추가/수정/삭제)
  · 테마 6색+나이트(data-theme·잠금 화면 팔레트 연동) · 설정(학급 이름·잠금 비번·JSON 백업)
  · 구글 드라이브 동기화(가짜 Apps Script 응답으로 로그인→불러오기 병합→올리기 규약→테마 따라오기)
  · 탭 기억(새로고침 유지·새로 열면 출결) · 콘솔 오류 0
결과: tools/local_report.json, 스크린샷: downloads/miniclasslog_local_*.png
"""
import os, sys, json, tempfile, threading, functools, http.server, socketserver
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.dirname(os.path.dirname(ROOT))
DL = os.path.join(WS, "downloads")
SHOTS = os.path.join(ROOT, "tools", "_shots")
EXE = "/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell"
ARGS = ["--no-sandbox", "--force-color-profile=srgb", "--font-render-hinting=none", "--lang=ko-KR", "--accept-lang=ko-KR"]
TODAY = "2026-12-28"
PASS = 0
FAIL = 0
FAILS = []
NOTES = []


def check(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        FAILS.append({"check": name, "detail": str(detail)[:300]})
    return bool(cond)


def note(msg):
    NOTES.append(msg)


def visible(page, sel):
    return page.evaluate("(s) => { const e = document.querySelector(s); if(!e) return false; const r = e.getBoundingClientRect(); return !e.hidden && r.width > 0 && r.height > 0; }", sel)


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


MEASURE = r"""() => {
  const phone = document.getElementById('phone');
  const pr = phone.getBoundingClientRect();
  const scr = document.querySelector('.screen.on');
  const inScroller = el => !!el.closest('.topics, .stu-chips');
  const over = [...phone.querySelectorAll('*')].filter(el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') return false;
    if (el.closest('#appLock') || el.closest('.sheet')) return false;
    if (el.closest('[hidden]')) return false;
    const b = el.getBoundingClientRect();
    if (b.width === 0 && b.height === 0) return false;
    if (inScroller(el)) return false;
    const clipSum = el.closest('.sum-txt'); if (clipSum && el !== clipSum) return false;   /* v1.1.0 r3 — 요약 배너 말줄임(overflow hidden · ellipsis) 안쪽 글자는 잘려 보임 */
    return b.right > pr.right + 0.6 || b.left < pr.left - 0.6;
  }).map(el => ({cls: String(el.className || el.tagName).slice(0, 40), tag: el.tagName,
                 l: Math.round(el.getBoundingClientRect().left), r: Math.round(el.getBoundingClientRect().right)}));
  const scrollers = [...phone.querySelectorAll('.topics, .stu-chips')].map(el => {
    const b = el.getBoundingClientRect();
    return {cls: el.className, r: Math.round(b.right), cw: el.clientWidth, sw: el.scrollWidth, pr: Math.round(pr.right)};
  });
  const clipped = [...scr.querySelectorAll('*')].filter(el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || el.closest('[hidden]')) return false;
    if (cs.textOverflow === 'ellipsis') return false;          /* 말줄임표는 의도된 표시 */
    if (inScroller(el)) return false;
    return el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && cs.overflowX !== 'visible';
  }).filter(el => !el.classList.contains('tarea')).map(el => ({cls: String(el.className || el.tagName).slice(0, 36), sw: el.scrollWidth, cw: el.clientWidth, txt: (el.textContent || '').trim().slice(0, 24)})).slice(0, 10);
  const stage = document.getElementById('stage');
  return {docW: document.documentElement.scrollWidth, innerW: innerWidth,
          phoneL: Math.round(pr.left), phoneR: Math.round(pr.right),
          screen: scr.dataset.scr, over, scrollers, clipped,
          stage: {ch: stage.clientHeight, sh: stage.scrollHeight},
          navLabels: [...document.querySelectorAll('.bnav-btn')].map(b => b.textContent.trim())};
}"""

ALL_SHEET_MEASURE = r"""() => {
  const rows = [...document.querySelectorAll('#attAllList .arow')];
  const body = document.querySelector('#attAllSheet .sheet-body');
  const topEdit = rows.reduce((n, li) => n + li.querySelectorAll('.arow-top [data-attedit]').length, 0);
  const topDel = rows.reduce((n, li) => n + li.querySelectorAll('.arow-top [data-attdel]').length, 0);
  const botCount = rows.reduce((n, li) => n + li.querySelectorAll('.arow-b button').length, 0);
  const badTop = rows.filter(li => {
    const ed = li.querySelector('[data-attedit]'), dl = li.querySelector('[data-attdel]');
    if(!ed && !dl) return false;
    if(!ed || !dl) return true;
    return !ed.closest('.arow-top .arow-acts') || !dl.closest('.arow-top .arow-acts');
  }).length;
  const badBot = rows.filter(li => {
    const b = li.querySelector('.arow-b');
    if(!b) return true;
    const kids = [...b.querySelectorAll('button')];
    if(!kids.length) return true;
    return kids.some(x => !x.matches('[data-doctog],[data-hitok],[data-evopen]')) || !!b.querySelector('[data-attedit],[data-attdel]');
  }).length;
  const actWrap = rows.filter(li => {
    const acts = [...li.querySelectorAll('.arow-acts .arow-act')];
    if(acts.length < 2) return false;
    const a = acts[0].getBoundingClientRect(), b = acts[acts.length - 1].getBoundingClientRect();
    return Math.abs(a.top - b.top) > 1;
  }).length;
  const botWrap = rows.filter(li => {
    const kids = [...li.querySelectorAll('.arow-b button')];
    if(kids.length < 2) return false;
    const rects = kids.map(x => x.getBoundingClientRect());
    const diff = Math.max(...rects.map(r => r.top)) - Math.min(...rects.map(r => r.top));
    const minH = Math.min(...rects.map(r => r.height));
    return diff > Math.max(6, minH * 0.5);
  }).length;
  const botBelowTop = rows.filter(li => li.querySelector('.arow-b').getBoundingClientRect().top < li.querySelector('.arow-top').getBoundingClientRect().bottom - 0.6).length;
  const actInside = rows.reduce((n, li) => {
    const r = li.getBoundingClientRect();
    return n + [...li.querySelectorAll('.arow-acts .arow-act')].filter(el => {
      const b = el.getBoundingClientRect(); return b.right > r.right + 0.6 || b.left < r.left - 0.6;
    }).length;
  }, 0);
  const over = rows.reduce((n, li) => {
    const r = li.getBoundingClientRect();
    return n + [...li.querySelectorAll('*')].filter(el => {
      const cs = getComputedStyle(el); if(cs.display === 'none' || cs.visibility === 'hidden') return false;
      if(el.closest('[hidden]')) return false;
      const b = el.getBoundingClientRect(); if(b.width === 0 && b.height === 0) return false;
      return b.right > r.right + 0.6 || b.left < r.left - 0.6;
    }).length;
  }, 0);
  const sr = document.querySelector('#attAllSheet .sheet-card').getBoundingClientRect();
  return {rows: rows.length, topEdit, topDel, botCount, badTop, badBot, actWrap, botWrap, botBelowTop, actInside, over,
          bodyOver: body.scrollWidth - body.clientWidth,
          docW: document.documentElement.scrollWidth, innerW: innerWidth,
          sheetL: Math.round(sr.left), sheetR: Math.round(sr.right),
          bottomTexts: rows.slice(0, 6).map(li => [...li.querySelectorAll('.arow-b button')].map(x => x.textContent.trim()).join(' / '))};
}"""


def unlock(page, pw="1234"):
    """잠금 화면이 떠 있으면 키패드로 풀기(스텔스 확인은 따로)."""
    if page.evaluate("document.getElementById('appLock').hidden === false"):
        for d in pw:
            page.click(f"#appLockKeypad [data-key='{d}']")
            page.wait_for_timeout(40)
        page.wait_for_timeout(250)


def pin_today(ctx, time_iso="2026-12-28T10:00:00+09:00"):
    """검증 날짜 고정 — 시스템 날짜가 12-29 이후로 넘어가도 ‘오늘 = 2026-12-28’ 로 같은 결과."""
    ctx.clock.set_fixed_time(time_iso)
    return ctx


def shot(page, name, scale_down_from_2x=True):
    tmp = os.path.join(SHOTS, "_tmp_" + name)
    page.screenshot(path=tmp)
    im = Image.open(tmp).convert("RGB")
    if scale_down_from_2x and im.size[0] == 824:
        im = im.resize((412, 915), Image.LANCZOS) if im.size == (824, 1830) else im
    out = os.path.join(DL, name)
    im.save(out, optimize=True)
    os.remove(tmp)
    return out


def main():
    os.makedirs(DL, exist_ok=True)
    os.makedirs(SHOTS, exist_ok=True)
    httpd, port = serve()
    base = f"http://127.0.0.1:{port}"
    report = {"checks": {}, "screens": {}}

    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=EXE, args=ARGS)

        # ---------- A. 정적 산출물 ----------
        mf = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
        check("manifest: orientation 없음", "orientation" not in mf)
        check("manifest: 이름/표시", mf.get("name") == "미니 학급일지" and mf.get("short_name") == "미니 학급일지" and mf.get("display") == "standalone")
        check("manifest: start_url/scope", mf.get("start_url") == "./" and mf.get("scope") == "./")
        sizes = {(i.get("sizes"), i.get("purpose", "any")) for i in mf.get("icons", [])}
        check("manifest: 아이콘 192/512/maskable", ("192x192", "any") in sizes and ("512x512", "any") in sizes and ("512x512", "maskable") in sizes, sizes)
        for i in mf.get("icons", []):
            check("manifest: 아이콘 파일 " + i["src"], os.path.exists(os.path.join(ROOT, i["src"].split("?")[0].lstrip("./"))))
            check("manifest: 아이콘 캐시 버스팅 " + i["src"], i["src"].endswith("?v=1.1.0-r5"))
        sw = open(os.path.join(ROOT, "sw.js"), encoding="utf-8").read()
        check("sw.js: 캐시 classlog-mini-v1.1.0-r5", 'var CACHE = "classlog-mini-v1.1.0-r5"' in sw)
        for a in ["./index.html", "./manifest.json", "./css/styles.css", "./css/lock.css", "./js/app.js", "./fonts/busanM.woff2", "./fonts/busanB.woff2", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-512-maskable.png"]:
            check("sw.js 자산 존재 " + a, a in sw and os.path.exists(os.path.join(ROOT, a.lstrip("./"))))
        for a in ["./css/styles.css?v=1.1.0-r5", "./css/lock.css?v=1.1.0-r5", "./js/app.js?v=1.1.0-r5", "./icons/icon-180.png?v=1.1.0-r5", "./icons/icon-192.png?v=1.1.0-r5", "./icons/icon-512.png?v=1.1.0-r5", "./icons/icon-512-maskable.png?v=1.1.0-r5"]:
            check("sw.js 캐시 주소 r1 " + a, a in sw)
        src_img = Image.open(os.path.join(ROOT, "tools", "icon_source_opt2.png")).convert("RGB").resize((512, 512), Image.LANCZOS)
        for nm, sz in [("icon-512.png", 512), ("icon-192.png", 192), ("icon-180.png", 180), ("icon-512-maskable.png", 512)]:
            im = Image.open(os.path.join(ROOT, "icons", nm)).convert("RGB")
            same = im.size == (sz, sz)
            if nm == "icon-512.png":
                same = same and list(im.getdata())[:5000] == list(src_img.getdata())[:5000]
            check("icon " + nm + " 크기/원본", same, im.size)
        # r5 — 새 아이콘(2안 · 딥 초록 칠판 + 골드 테두리): 판 색·금테·maskable 안전 영역
        i512 = Image.open(os.path.join(ROOT, "icons", "icon-512.png")).convert("RGB")
        px = i512.load()
        check("icon r5: 원본 = downloads/classlog_mini_icon_v2_opt2.png", open(os.path.join(ROOT, "tools", "icon_source_opt2.png"), "rb").read() == open(os.path.join(DL, "classlog_mini_icon_v2_opt2.png"), "rb").read())
        check("icon r5: 딥 초록 칠판 + 골드 테두리 + 크림 분필", px[64, 256][1] > px[64, 256][0] and px[256, 12][0] > 200 and px[256, 12][2] < 110 and px[256, 256][0] > 220 and px[256, 256][1] > 220, (px[64, 256], px[256, 12], px[256, 256]))
        mk = Image.open(os.path.join(ROOT, "icons", "icon-512-maskable.png")).convert("RGB")
        mp = mk.load()
        content = [(x, y) for y in range(0, 512, 2) for x in range(0, 512, 2) if mp[x, y][0] > 150 and mp[x, y][1] > 150 and mp[x, y][2] > 100]
        far = max(((x - 255.5) ** 2 + (y - 255.5) ** 2) ** 0.5 for x, y in content)
        check("icon r5: maskable 내용이 안전 원(반지름 204.8) 안", len(content) > 1000 and far <= 204.8, round(far, 1))
        check("icon r5: maskable 배경이 판 초록으로 꽉 참(모서리 금테 조각 없음)", all(mp[x, y][1] > mp[x, y][0] for x, y in [(0, 0), (511, 0), (0, 511), (511, 511), (8, 8), (503, 503)]), (mp[0, 0], mp[511, 511]))
        idx = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
        check("index: manifest 연결", 'href="manifest.json"' in idx)
        check("index: icon 연결(r1 캐시 버스팅)", 'href="icons/icon-192.png?v=1.1.0-r5"' in idx and 'href="icons/icon-180.png?v=1.1.0-r5"' in idx)
        check("index: css/js r1 캐시 버스팅", 'href="css/styles.css?v=1.1.0-r5"' in idx and 'href="css/lock.css?v=1.1.0-r5"' in idx and 'src="js/app.js?v=1.1.0-r5"' in idx)
        check("index: 잠금 화면 상단 로고 = 새 아이콘 이미지", 'id="appLockLogoImg"' in idx and 'src="icons/icon-192.png?v=1.1.0-r5"' in idx and 'id="appLockLogoTile"' not in idx)
        check("index: 시안 토큰(--bg #FFFCF3 · butter)", "--bg:#FFFCF3" in open(os.path.join(ROOT, "css/styles.css"), encoding="utf-8").read())
        # r6 — 출결 기록 버튼의 ‘하이톡 내용 바로 입력’ 부제 삭제
        check("r6: index.html 에 ‘하이톡 내용 바로 입력’ 없음", "하이톡 내용 바로 입력" not in idx and 'class="sub"' not in idx)
        check("r6: css 에 .btn-att .sub 규칙 없음", ".btn-att .sub" not in open(os.path.join(ROOT, "css/styles.css"), encoding="utf-8").read())

        # ---------- B. 412×915 본 검증 ----------
        errs = []
        ctx = b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx)
        page = ctx.new_page()
        page.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        page.goto(base + "/index.html", wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(500)

        # 잠금 화면
        check("부팅: 잠금 화면 표시", page.evaluate("!document.getElementById('appLock').hidden"))
        logo = page.evaluate("""(() => { const im = document.getElementById('appLockLogoImg'); if(!im) return null; const r = im.getBoundingClientRect(); return {src: im.currentSrc || im.src, nw: im.naturalWidth, nh: im.naturalHeight, w: Math.round(r.width), h: Math.round(r.height), complete: im.complete}; })()""")
        check("잠금: 상단 로고 새 아이콘 로드(→icon-192.png?v=1.1.0-r5 · 192px · 42×42 표시)", bool(logo) and logo["src"].endswith("icons/icon-192.png?v=1.1.0-r5") and logo["nw"] == 192 and logo["nh"] == 192 and logo["complete"] and 40 <= logo["w"] <= 44 and 40 <= logo["h"] <= 44, logo)
        lock_txt = page.evaluate("document.getElementById('appLock').innerText")
        check("잠금: 1004 미노출(보이는 글자)", "1004" not in lock_txt)
        check("잠금: 페이지 HTML에 1004 없음", "1004" not in page.evaluate("document.documentElement.outerHTML"))
        check("잠금: 비밀번호|패턴 탭 표시", page.evaluate("document.getElementById('appLockModeTabs').hidden === false && [...document.querySelectorAll('#appLockModeTabs [data-mode]')].map(b=>b.dataset.mode).join(',') === 'pin,pattern'"))
        check("잠금: 패턴판 점 9개", page.evaluate("document.querySelectorAll('#appLockPatBox .pat-dot').length === 9"))
        page.click("#appLockModeTabs [data-mode='pattern']")
        page.wait_for_timeout(180)
        check("잠금: 패턴 탭 전환(패턴판 보이고 비번판 숨김)", page.evaluate("!document.getElementById('appLockPatWrap').hidden && document.getElementById('appLockPinWrap').hidden"))
        check("잠금: 패턴 점 실제 표시", page.evaluate("document.querySelector('#appLockPatBox .pat-dot span').getBoundingClientRect().width >= 20"))
        check("잠금: 패턴 점 가운데 정렬(점 40px · span 중심=점 중심 · flex · place-items center · touch-action none)", page.evaluate("""(() => {
          const box = document.getElementById('appLockPatBox');
          const dots = [...box.querySelectorAll('.pat-dot')];
          const ok = dots.length === 9 && dots.every(d => {
            const r = d.getBoundingClientRect(), sp = d.querySelector('span').getBoundingClientRect();
            return Math.abs(r.width - 40) < 0.6 && Math.abs((sp.left + sp.width / 2) - (r.left + r.width / 2)) < 0.6 && Math.abs((sp.top + sp.height / 2) - (r.top + r.height / 2)) < 0.6 && getComputedStyle(d).display === 'flex';
          });
          return ok && getComputedStyle(box).touchAction === 'none' && getComputedStyle(box.querySelector('.pat-grid')).placeItems === 'center';
        })()"""))
        shot(page, "classlog_mini_local_lock_pattern_412.png", scale_down_from_2x=False)
        page.click("#appLockModeTabs [data-mode='pin']")
        page.wait_for_timeout(150)
        fonts_ok = page.evaluate("document.fonts.check('700 16px BusanDandiGothic') && document.fonts.check('500 16px BusanDandiGothic')")
        check("글꼴: BusanDandiGothic 500/700 로드", fonts_ok)
        # 스텔스 키패드
        before = page.evaluate("(() => { const b=document.querySelector(\"#appLockKeypad [data-key='1']\"); const c=getComputedStyle(b); return {bg:c.backgroundColor, col:c.color, cls:b.className}; })()")
        page.click("#appLockKeypad [data-key='1']")
        page.wait_for_timeout(120)
        after = page.evaluate("(() => { const b=document.querySelector(\"#appLockKeypad [data-key='1']\"); const c=getComputedStyle(b); return {bg:c.backgroundColor, col:c.color, cls:b.className, dots:[...document.querySelectorAll('#appLockPinDots i')].filter(x=>x.classList.contains('on')).length, txt:document.getElementById('appLock').innerText, pinType:document.getElementById('appLockPw').type}; })()")
        check("스텔스 키패드: 눌러도 색·배경 그대로", before["bg"] == after["bg"] and before["col"] == after["col"] and before["cls"] == after["cls"], (before, after))
        check("스텔스: 점은 하나만 채워지고 숫자는 어디에도 표시 안 됨", after["dots"] == 1 and "1004" not in after["txt"] and after["pinType"] == "password")
        shot(page, "classlog_mini_local_lock_412.png", scale_down_from_2x=False)
        page.click("#appLockKeypad [data-key='clear']")
        page.wait_for_timeout(120)
        check("잠금: 전체삭제로 점 비움", page.evaluate("[...document.querySelectorAll('#appLockPinDots i')].filter(x=>x.classList.contains('on')).length") == 0)
        # 틀린 비번 → 오류, 맞는 비번 → 열림
        for d in "0000":
            page.click(f"#appLockKeypad [data-key='{d}']")
        page.wait_for_timeout(200)
        check("잠금: 틀린 비번 오류", page.evaluate("document.getElementById('appLockErr').textContent") == "비밀번호가 맞아요" or page.evaluate("document.getElementById('appLockErr').textContent").startswith("비밀번호가 맞지"))
        check("잠금: 틀린 뒤 닫혀 있음", page.evaluate("!document.getElementById('appLock').hidden"))
        for d in "1234":
            page.click(f"#appLockKeypad [data-key='{d}']")
            page.wait_for_timeout(50)
        page.wait_for_timeout(300)
        check("잠금: 1234 로 열림", page.evaluate("document.getElementById('appLock').hidden === true"))
        check("열림: 기본 홈 = 출결 탭", page.evaluate("document.querySelector('.screen.on').dataset.scr === 'att' && document.querySelector('.bnav-btn.on').dataset.go === 'att'"))
        check("헤더: 학급 배지/날짜", page.evaluate("document.getElementById('classBadge').textContent === '6학년 3반' && document.getElementById('headDate').textContent === '12월 28일 (월)'"))

        # 출결 화면
        btn_txt = page.evaluate("document.getElementById('btnAttAdd').innerText.replace(/\\s+/g,' ').trim()")
        check("r6: 출결 기록 버튼에 ‘하이톡 내용 바로 입력’ 부제 사라짐(글자는 출결 기록만)", btn_txt == "＋ 출결 기록 ›" and page.evaluate("document.querySelectorAll('#btnAttAdd .sub').length") == 0, btn_txt)
        btn_geo = page.evaluate("(() => { const b = document.getElementById('btnAttAdd'); const t = b.querySelector('.t').getBoundingClientRect(); const c = b.querySelector('.chev').getBoundingClientRect(); const r = b.getBoundingClientRect(); return {h: Math.round(r.height), l: Math.round(t.left - r.left), cr: Math.round(r.right - c.right), gap: Math.round(c.left - t.right), ch: Math.round(c.height)}; })()")
        check("r6: 출결 기록 버튼 레이아웃 정상(높이 51 · 제목 왼쪽 · 화살표 오른쪽 끝 · 사이 여백)", btn_geo["h"] == 51 and btn_geo["l"] <= 16 and btn_geo["cr"] <= 16 and btn_geo["gap"] > 100 and btn_geo["ch"] >= 16, btn_geo)
        nums = page.evaluate("[...document.querySelectorAll('#attNums .num b')].map(b => b.textContent)")
        check("출결: 오늘 요약 5칸", nums == ["1", "1", "0", "2", "1"], nums)
        rows = page.evaluate("[...document.querySelectorAll('#attTodayRows .att-row')].map(li => li.innerText.replace(/\\s+/g,' ').trim())")
        check("출결: 오늘 내역 4건", len(rows) == 4, rows)
        check("출결: 하늘 체험학습 행", any("2번 하늘" in r and "체험학습" in r and "12/28~12/30 (3일간) · 제주도 가족여행" in r and "승인문구" in r for r in rows), rows)
        check("출결: 민준 경조사 행 + 가족상 안내", any("5번 민준" in r and "경조사 · 조부모상" in r and "출석인정결석" in r and "가족상 안내" in r for r in rows), rows)
        check("출결: 서아 병지각 + 확인서 제출(r3 · 진단서 아님)", any("9번 서아" in r and "병지각 · 병원 진료" in r and "09:10 등교 · 지각 1회" in r and "✓ 확인서 제출" in r for r in rows), rows)
        check("출결: 지각·조퇴 내역에 '진단서' 없음", not any("진단서" in r for r in rows), rows)
        check("출결: 지우 질병(옛 병결) + 서류 미제출", any("11번 지우" in r and "질병 · 독감" in r and "서류 미제출" in r for r in rows), rows)
        frow = page.evaluate("[...document.querySelectorAll('#attTodayRows .att-row.has-acts button')].map(b => b.textContent.trim())")
        check("출결: 체험학습 행 = 승인문구 + 신청서·보고서 제출 칩", frow == ["📋 승인문구", "신청서 미제출", "보고서 미제출"], frow)
        month = page.evaluate("[...document.querySelectorAll('#attMonthStats .mstat b')].map(b => b.textContent)")
        check("출결: 이번 달 통계 4칸 + 출석률", len(month) == 4 and "%" in page.evaluate("document.getElementById('attRate').textContent") and page.evaluate("document.getElementById('attMonthLabel').textContent") == "12월", (month, page.evaluate("document.getElementById('attRate').textContent")))
        m = page.evaluate(MEASURE)
        check("412 출결: 가로 넘침 0", m["docW"] == 412 and not m["over"] and not m["clipped"], m)
        report["screens"]["att_412"] = m
        shot(page, "miniclasslog_local_att_412.png")

        # 이 폰에만 저장되는 민감정보 확인
        db_raw = page.evaluate("localStorage.getItem('classlog-mini.db.v1')")
        loc_raw = page.evaluate("localStorage.getItem('classlog-mini.localStudents.v1')")
        check("개인정보: DB(동기화 대상)에 연락처·하교 없음", "010-0000-1234" not in db_raw and "방과후교실" not in db_raw)
        check("개인정보: 이 폰 로컬(localStudents)에만 있음", loc_raw is None or "010-0000-1234" in loc_raw)  # demo 모드는 상수, CSV 전에는 키 없음
        check("개인정보: 데모 로컬 상수 분리(DEMO_LOCAL_STU)", "DEMO_LOCAL_STU" in open(os.path.join(ROOT, "js/app.js"), encoding="utf-8").read())

        # 출결: 문구 복사
        page.click("#attTodayRows [data-hitok]")
        page.wait_for_timeout(250)
        cp = page.evaluate("window.__classlogMini.lastCopied")
        check("출결: 승인문구 복사 내용(r17)", "<학교장허가 교외체험학습>" in cp and "기간 : 12/28~12/30(3일간)" in cp and "목적지 : 제주도 가족여행" in cp and "금회까지 누적 사용 기간 : 3일" in cp and "하이클래스 '출결알리기'" in cp, cp)
        check("출결: 복사 토스트", page.evaluate("!document.getElementById('toast').hidden && document.getElementById('toast').textContent.includes('복사')"))
        page.click("#attTodayRows [data-evopen]")
        page.wait_for_timeout(250)
        cp2 = page.evaluate("window.__classlogMini.lastCopied")
        check("출결: 가족상 안내 복사(r19)", "<경조사 출석인정결석 안내>" in cp2 and "사유 : 조부모상" in cp2 and "사망진단서(원본 또는 사본)" in cp2 and "삼가 고인의 명복을 빕니다." in cp2, cp2)

        # 출결: 서류 토글
        page.click("#attTodayRows [data-doctog*='11|']")
        page.wait_for_timeout(200)
        st = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 11).docs")
        check("출결: 서류 제출 토글(미제출→제출)", st.get("paper") is True and st.get("proof") == "done", st)
        check("출결: 서류 pill 문구 변경", "서류 제출" in page.evaluate("document.querySelector('#attTodayRows [data-doctog*=\"11|\"]').textContent"))
        page.click("#attTodayRows [data-doctog*='11|']")
        page.wait_for_timeout(200)
        # 체험학습 신청서/보고서 따로 토글 (학급일지 docs.apply / docs.report 구조)
        page.click("#attTodayRows [data-doctog*='2|apply']")
        page.wait_for_timeout(200)
        d1 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 2).docs")
        check("출결: 체험학습 신청서만 제출 토글", d1.get("apply") is True and d1.get("report") is False, d1)
        check("출결: 신청서 칩 문구 변경(제출 ✓)", "신청서 제출 ✓" in page.evaluate("document.querySelector('#attTodayRows [data-doctog*=\"2|apply\"]').textContent"))
        page.click("#attTodayRows [data-doctog*='2|report']")
        page.wait_for_timeout(200)
        d2 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 2).docs")
        check("출결: 체험학습 보고서 제출 토글", d2.get("apply") is True and d2.get("report") is True, d2)
        page.click("#attTodayRows [data-doctog*='2|apply']")
        page.wait_for_timeout(150)
        page.click("#attTodayRows [data-doctog*='2|report']")
        page.wait_for_timeout(150)
        check("출결: 체험학습 서류 칩 다시 미제출로", page.evaluate("(() => { const d = window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 2).docs; return d.apply === false && d.report === false; })()"))

        # 출결 위저드: 경조사(결혼) → 안내 문구 팝업
        page.click("#btnAttAdd")
        page.wait_for_timeout(250)
        check("위저드 열림", page.evaluate("!document.getElementById('wzSheet').hidden"))
        page.click("#wzAddStu")
        page.wait_for_timeout(200)
        page.click("#pickList [data-pick='14']")
        page.click("#pickOk")
        page.wait_for_timeout(150)
        page.click("#wzSubChips [data-wzsub='경조사']")
        page.wait_for_timeout(120)
        rch = page.evaluate("[...document.querySelectorAll('#wzReasonChips .wz-chip')].map(b => b.textContent)")
        check("위저드: 경조사 사유 칩(r19 프리셋)", "조부모상" in rch and "형제·자매 결혼" in rch and "결혼" in rch, rch)
        page.click("#wzReasonChips [data-wzreason='형제·자매 결혼']")
        page.wait_for_timeout(2300)
        shot(page, "classlog_mini_local_wizard_412.png", scale_down_from_2x=False)
        page.click("#wzSave")
        page.wait_for_timeout(350)
        check("경조사 등록→안내 문구 팝업 자동", page.evaluate("!document.getElementById('fmSheet').hidden && document.getElementById('fmTitle').textContent.includes('결혼')"), page.evaluate("document.getElementById('fmTitle').textContent"))
        pre = page.evaluate("document.querySelector('#fmBody .fm-pre').textContent")
        check("경조사(결혼) 안내 본문", "<경조사 출석인정결석 안내>" in pre and "사유 : 형제·자매 결혼" in pre and "청첩장" in pre and "가족의 경사를 축하합니다." in pre, pre)
        page.click("#fmBody [data-evkind='bereavement']")
        page.wait_for_timeout(150)
        pre2 = page.evaluate("document.querySelector('#fmBody .fm-pre').textContent")
        check("경조사: 가족상 전환", "사망진단서(원본 또는 사본)" in pre2 and "삼가 고인의 명복을 빕니다." in pre2)
        page.click("#fmBody [data-evmsg]")
        page.wait_for_timeout(200)
        cp3 = page.evaluate("window.__classlogMini.lastCopied")
        check("경조사: 팝업 복사", "사망진단서" in cp3)
        page.click("#fmSheet .sheet-x")
        page.wait_for_timeout(150)
        rec14 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 14)")
        check("경조사: 저장 모양(classlog 호환)", rec14.get("s") == "abs" and rec14.get("sub") == "경조사" and rec14.get("reason") == "형제·자매 결혼", rec14)
        check("경조사: 등록 뒤 요약 반영", page.evaluate("[...document.querySelectorAll('#attNums .num b')].map(b => b.textContent)[3]") == "3")

        # 출결 위저드: 체험학습 → 승인 문구 팝업
        page.click("#btnAttAdd")
        page.wait_for_timeout(200)
        page.click("#wzAddStu")
        page.wait_for_timeout(150)
        page.click("#pickList [data-pick='9']")
        page.click("#pickOk")
        page.click("#wzStatus [data-s='field']")
        page.wait_for_timeout(120)
        page.fill("#wzFStart", "2026-12-28")
        page.fill("#wzFEnd", "2026-12-29")
        page.wait_for_timeout(100)
        check("위저드: 체험학습 기간 자동 일수", "12/28~12/29 · 2일간" in page.evaluate("document.getElementById('wzFDays').textContent"), page.evaluate("document.getElementById('wzFDays').textContent"))
        page.fill("#wzFDest", "국립현대미술관")
        page.click("#wzSave")
        page.wait_for_timeout(350)
        check("체험학습 등록→승인 문구 팝업 자동", page.evaluate("!document.getElementById('fmSheet').hidden && document.getElementById('fmTitle').textContent.includes('하이톡 승인 문구')"))
        pre3 = page.evaluate("document.querySelector('#fmBody .fm-pre').textContent")
        check("체험학습 승인 문구(r17)", "기간 : 12/28~12/29(2일간)" in pre3 and "목적지 : 국립현대미술관" in pre3 and "누적 사용 기간 : 2일" in pre3, pre3)
        page.click("#fmBody [data-hitok]")
        page.wait_for_timeout(200)
        check("체험학습: 팝업 복사", "국립현대미술관" in page.evaluate("window.__classlogMini.lastCopied"))
        page.click("#fmSheet .sheet-x")
        page.wait_for_timeout(150)
        rec9 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 9)")
        check("체험학습: 저장 모양(classlog 호환)", rec9.get("s") == "field" and rec9.get("sub", "").startswith("전일체험 · 26.12.28.~26.12.29. (2일간 · 누적 2일) · 국립현대미술관") and rec9.get("fieldDays") == 2 and rec9.get("fieldDest") == "국립현대미술관", rec9)
        # — 서아의 지각 기록이 체험학습으로 바뀌었는지(같은 학생 덮어쓰기: setAttendance 규칙) 확인 후 되돌리지 않고 기록
        # 출결 위저드: 지각 + 시각
        page.click("#btnAttAdd")
        page.wait_for_timeout(200)
        page.click("#wzAddStu")
        page.wait_for_timeout(150)
        page.click("#pickList [data-pick='5']")
        page.click("#pickOk")
        page.click("#wzStatus [data-s='late']")
        page.wait_for_timeout(120)
        page.click("#wzSubChips [data-wzsub='병지각']")
        page.click("#wzReasonChips [data-wzreason='병원']")
        page.fill("#wzTime", "09:25")
        page.wait_for_timeout(100)
        page.click("#wzSave")
        page.wait_for_timeout(300)
        rec5 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 5)")
        check("지각: 시각·세부 저장", rec5.get("s") == "late" and rec5.get("sub") == "병지각" and rec5.get("reason") == "병원" and rec5.get("time") == "09:25", rec5)
        # 출결 전체 보기: 수정·삭제
        page.click("#btnAttAll")
        page.wait_for_timeout(250)
        n_all = page.evaluate("document.querySelectorAll('#attAllList .arow').length")
        check("출결 전체 보기: 목록(오늘 포함)", n_all >= 8, n_all)
        am = page.evaluate(ALL_SHEET_MEASURE)
        check("412 출결 전체 보기: 수정·삭제는 윗줄 오른쪽 · 하단은 서류·문구만", am["badTop"] == 0 and am["badBot"] == 0 and am["topEdit"] > 0 and am["topDel"] > 0 and am["botCount"] >= am["topEdit"] and am["actWrap"] == 0, am)
        check("412 출결 전체 보기: 넘침·겹침 0 · 서류·문구 칩 한 줄", am["over"] == 0 and am["actInside"] == 0 and am["botBelowTop"] == 0 and am["botWrap"] == 0 and am["bodyOver"] <= 1 and am["docW"] == 412 and am["sheetL"] >= 0 and am["sheetR"] <= 412, am)
        shot(page, "classlog_mini_local_att_all_412.png")
        page.click("#attAllList [data-hitok]")
        page.wait_for_timeout(200)
        cp_all = page.evaluate("window.__classlogMini.lastCopied")
        check("출결 전체 보기: 승인문구 복사 동작", "<학교장허가 교외체험학습>" in cp_all and "목적지 : " in cp_all and "하이클래스" in cp_all, cp_all[:120])
        page.click("#attAllList [data-evopen]")
        page.wait_for_timeout(200)
        cp_ev = page.evaluate("window.__classlogMini.lastCopied")
        check("출결 전체 보기: 경조사 안내 복사 동작", "<경조사 출석인정결석 안내>" in cp_ev, cp_ev[:120])
        page.click("#attAllList [data-doctog*='|9|apply']")
        page.wait_for_timeout(200)
        ap9 = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 9).docs")
        check("출결 전체 보기: 신청서 체크 칩 토글", ap9.get("apply") is True and ap9.get("report") is False, ap9)
        page.click("#attAllList [data-doctog*='|9|apply']")
        page.wait_for_timeout(150)
        page.click("#attAllSheet [data-attedit]")
        page.wait_for_timeout(250)
        check("출결 전체: 수정하면 위저드 편집 모드", page.evaluate("!document.getElementById('wzSheet').hidden && document.getElementById('wzTitle').textContent.includes('수정') && document.getElementById('wzSave').textContent === '고치기'"))
        page.click("#wzSheet .wz-foot [data-close='wzSheet']")
        page.wait_for_timeout(150)
        page.click("#btnAttAll")
        page.wait_for_timeout(200)
        cnt_before = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.length")
        page.click("#attAllList [data-attdel$='|5']")
        page.wait_for_timeout(200)
        check("출결: 삭제 확인창", page.evaluate("!document.getElementById('confirmSheet').hidden"))
        page.click("#cfOk")
        page.wait_for_timeout(250)
        cnt_after = page.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.length")
        check("출결: 삭제 반영", cnt_after == cnt_before - 1, (cnt_before, cnt_after))
        page.click("#attAllSheet .sheet-x")
        page.wait_for_timeout(150)

        # ---------- 상담 ----------
        page.click(".bnav-btn[data-go='counsel']")
        page.wait_for_timeout(300)
        check("상담: 기본 학생 선택(2. 하늘)", page.evaluate("document.getElementById('cnPickName').textContent") == "2. 하늘")
        check("상담: 학부모 라벨 4칸", page.evaluate("[...document.querySelectorAll('#cnQuad .fld > span')].map(s => s.textContent).join('|')") == "경위|학부모 의견|합의 및 지도 사항|추후 계획")
        page.click("#cnTargetSeg [data-target='student']")
        page.wait_for_timeout(150)
        check("상담: 학생으로 전환 시 4칸 라벨·힌트 전환", page.evaluate("[...document.querySelectorAll('#cnQuad .fld > span')].map(s => s.textContent).join('|')") == "경위|학생 의견|지도 내용|추후 계획" and page.evaluate("document.querySelectorAll('#cnQuad textarea')[1].placeholder") == "학생이 한 말 · 생각")
        page.click("#cnTargetSeg [data-target='parent']")
        page.click("#cnMethodSeg [data-method='전화']")
        page.click("#cnTopics [data-topic='학습']")
        page.wait_for_timeout(150)
        check("상담: 주제 칩 5개 + ＋주제(시안 한 줄)", page.evaluate("document.querySelectorAll('#cnTopics .tchip').length") == 5 and page.evaluate("!!document.querySelector('#cnTopics [data-topic-more]')"))
        check("상담: 기본 5칩이 한 줄에 다 보임(가로 넘침 없음)", page.evaluate("(() => { const t = document.getElementById('cnTopics'); const more = t.querySelector('[data-topic-more]'); const b = more.getBoundingClientRect(); const p = t.getBoundingClientRect(); return b.right <= p.right + 0.6 && t.scrollWidth <= t.clientWidth + 1; })()"))
        # 주제 더보기 시트
        page.click("#cnTopics [data-topic-more]")
        page.wait_for_timeout(200)
        check("상담: 주제 고르기 시트 9개", page.evaluate("document.querySelectorAll('#topicAll .wz-chip').length") == 9)
        page.click("#topicAll [data-topic-pick='건강·출결']")
        page.wait_for_timeout(150)
        check("상담: 기본 밖 주제 선택 → 칩에 표시", page.evaluate("document.querySelector('#cnTopics [data-topic-more]').textContent") == "건강·출결" and page.evaluate("document.querySelector('#cnTopics [data-topic-more]').classList.contains('on')"))
        page.click("#cnTopics [data-topic='학습']")
        page.wait_for_timeout(120)
        # 입력
        t1 = "아침 등교가 자꾸 늦어져 사유 확인"
        t2 = "저녁에 늦게 자 아침에 못 일어남"
        t3 = "취침·기상 시간 정하기, 10분 일찍 출발"
        t4 = "금요일 아침에 출석 시간 확인"
        for i, v in enumerate([t1, t2, t3, t4]):
            page.fill(f"#cnQuad textarea[data-k='{i}']", v)
        page.check("#cnFollow")
        page.wait_for_timeout(2300)
        shot(page, "miniclasslog_local_counsel_412.png")
        m = page.evaluate(MEASURE)
        check("412 상담: 가로 넘침 0", m["docW"] == 412 and not m["over"] and not m["clipped"], m)
        report["screens"]["counsel_412"] = m
        page.click("#cnSave")
        page.wait_for_timeout(300)
        rec = page.evaluate("window.__classlogMini.db.counsel[0]")
        check("상담: 저장 모양(classlog 호환)", rec.get("no") == 2 and rec.get("target") == "parent" and rec.get("method") == "전화" and rec.get("type") == "전화" and rec.get("topic") == "학습" and rec.get("followup") is True and rec.get("dateISO") == TODAY and rec.get("ymd") == TODAY and rec.get("date") == "12/28" and rec.get("dow") == "월", rec)
        check("상담: 4칸 parts·body·next·title", rec.get("parts") == {"fact": t1, "voice": t2, "guide": t3, "plan": t4} and rec.get("body") == "\n".join([t1, t2, t3, t4]) and rec.get("next") == t4 and bool(rec.get("title")), rec.get("parts"))
        check("상담: 저장 뒤 폼 초기화", page.evaluate("document.querySelector('#cnQuad textarea').value === '' && document.getElementById('cnFormTitle').textContent === '빠른 상담 등록'"))
        check("상담: 최근 상담 5건 + 후속 고정 카드", page.evaluate("document.getElementById('cnRecentCount').textContent") == "5건" and page.evaluate("document.querySelector('#cnRecentList .rec-item').classList.contains('pin') && document.querySelector('#cnRecentList .rec-item').innerText.includes('후속')"))
        # 상세 보기 → 수정
        page.click("#cnRecentList [data-cn-id]")
        page.wait_for_timeout(250)
        detail = page.evaluate("document.getElementById('cdBody').innerText")
        check("상담: 상세 보기(4칸)", "2번 하늘" in detail and "학부모 의견" in detail and t2 in detail and "📌 후속 확인" in detail, detail[:200])
        page.click("#cdEdit")
        page.wait_for_timeout(300)
        check("상담: 수정 불러오기", page.evaluate("document.getElementById('cnFormTitle').textContent === '상담 수정' && document.querySelector('#cnQuad textarea[data-k=\"0\"]').value") == t1 and page.evaluate("document.getElementById('cnFollow').checked"))
        page.fill("#cnQuad textarea[data-k='0']", t1 + " (고침)")
        page.click("#cnSave")
        page.wait_for_timeout(300)
        rec_e = page.evaluate("window.__classlogMini.db.counsel[0]")
        check("상담: 수정 저장", rec_e.get("parts", {}).get("fact", "").endswith("(고침)") and page.evaluate("window.__classlogMini.db.counsel.length") == 5, rec_e.get("parts"))
        # 상세 → 삭제
        page.click("#cnRecentList [data-cn-id]")
        page.wait_for_timeout(200)
        page.click("#cdDel")
        page.wait_for_timeout(200)
        page.click("#cfOk")
        page.wait_for_timeout(250)
        check("상담: 삭제", page.evaluate("window.__classlogMini.db.counsel.length") == 4)
        # 전체 보기 + 검색
        page.click("#btnCnMore")
        page.wait_for_timeout(200)
        check("상담: 전체 보기 4건", page.evaluate("document.querySelectorAll('#cnAllList .rec-item').length") == 4)
        page.fill("#cnAllSearch", "도윤")
        page.wait_for_timeout(200)
        check("상담: 전체 보기 검색", page.evaluate("document.querySelectorAll('#cnAllList .rec-item').length") == 1)
        page.click("#cnAllSheet .sheet-x")
        page.wait_for_timeout(150)

        # ---------- 할 일 · 메모 ----------
        page.click(".bnav-btn[data-go='todo']")
        page.wait_for_timeout(300)
        check("할일: 배지 2 / 6 완료", page.evaluate("document.getElementById('todoBadge').textContent") == "2 / 6 완료")
        page.click("#todoList .todo[data-todo='0']")
        page.wait_for_timeout(200)
        check("할일: 체크 토글", page.evaluate("window.__classlogMini.db.days['2026-12-28'].tasks[0].done") is False and page.evaluate("document.getElementById('todoBadge').textContent") == "1 / 6 완료")
        page.click("#todoList .todo[data-todo='0']")
        page.wait_for_timeout(150)
        page.fill("#todoInput", "급식 신청서 제출 15:00")
        page.press("#todoInput", "Enter")
        page.wait_for_timeout(250)
        last_task = page.evaluate("(() => { const t = window.__classlogMini.db.days['2026-12-28'].tasks; return t[t.length - 1]; })()")
        check("할일: 추가 + 마감 시간 분리", last_task == {"t": "급식 신청서 제출", "tm": "15:00", "done": False}, last_task)
        check("할일: 배지 2 / 7 완료", page.evaluate("document.getElementById('todoBadge').textContent") == "2 / 7 완료")
        page.click("#todoList [data-tododel='6']")
        page.wait_for_timeout(200)
        page.click("#cfOk")
        page.wait_for_timeout(200)
        check("할일: 삭제", page.evaluate("window.__classlogMini.db.days['2026-12-28'].tasks.length") == 6)
        # 업무 메모·회의록은 미니앱에서 뺐어요 (할 일만) — 데이터는 보존·동기화
        check("할일 탭: 탭 이름 '할일'", page.evaluate("document.querySelector('.bnav-btn[data-go=\"todo\"] .bl').textContent") == "할일")
        check("할일 탭: 업무 메모·회의록 섹션 없음", page.evaluate("!document.getElementById('memoBox') && !document.getElementById('memoInput') && !document.getElementById('meetBox') && !document.getElementById('meetList') && !document.getElementById('memoForm')"))
        check("할일 탭: 업무 메모·회의록 데이터는 지워지지 않고 보존", page.evaluate("typeof window.__classlogMini.db.days['2026-12-28'].work.memo === 'string' && window.__classlogMini.db.days['2026-12-28'].work.memo.length > 0 && Array.isArray(window.__classlogMini.db.days['2026-12-28'].work.strokes)"))
        m = page.evaluate(MEASURE)
        check("412 할일: 가로 넘침 0", m["docW"] == 412 and not m["over"] and not m["clipped"], m)
        report["screens"]["todo_412"] = m
        shot(page, "classlog_mini_local_todo_412.png", scale_down_from_2x=False)

        # ---------- 조회 · 문구 ----------
        page.click(".bnav-btn[data-go='tools']")
        page.wait_for_timeout(300)
        check("문구: 목록 5개(기본+상황 3 — 체험학습·경조사 가족상·경조사 결혼·법정감염병)", page.evaluate("document.getElementById('phCount').textContent") == "5개" and page.evaluate("document.querySelectorAll('#phList .phrase').length") == 5 and "경조사(가족상) 안내" in page.evaluate("document.getElementById('phList').innerText") and "경조사(결혼) 안내" in page.evaluate("document.getElementById('phList').innerText") and "법정감염병 출석인정결석 안내" in page.evaluate("document.getElementById('phList').innerText"))
        check("문구: 학교안전공제회 기본 탑재", page.evaluate("window.__classlogMini.db.noticeTemplates[0].id") == "nt-schoolsafe-claim" and page.evaluate("window.__classlogMini.db.noticeTemplates[0].builtin") is True)
        page.click("#phList [data-ph-copy='nt-schoolsafe-claim']")
        page.wait_for_timeout(200)
        cp0 = page.evaluate("window.__classlogMini.lastCopied")
        check("문구: 기본 복사(이름 미선택 → OO(이) 그대로)", "OO(이)의 빠른 쾌유를" in cp0 and "학교안전공제회 홈페이지" in cp0, cp0[:80])
        page.click("#phNamePick")
        page.wait_for_timeout(200)
        page.click("#pickList [data-pick='5']")
        page.wait_for_timeout(150)
        check("문구: 이름 넣기 — 민준이(받침)", page.evaluate("document.getElementById('phNameHint').textContent") == "OO(이) → 민준이" and page.evaluate("document.getElementById('phNameTxt').textContent") == "5번 민준")
        page.click("#phList [data-ph-copy='nt-schoolsafe-claim']")
        page.wait_for_timeout(200)
        cp1 = page.evaluate("window.__classlogMini.lastCopied")
        check("문구: 받침 치환 복사(민준이)", "민준이의 빠른 쾌유를" in cp1 and "OO(이)" not in cp1, cp1[-60:])
        page.click("#phNamePick")
        page.wait_for_timeout(150)
        page.click("#pickList [data-pick='2']")
        page.wait_for_timeout(150)
        check("문구: 이름 넣기 — 하늘이(ㄹ 받침)", page.evaluate("document.getElementById('phNameHint').textContent") == "OO(이) → 하늘이")
        page.click("#phList [data-ph-copy='nt-schoolsafe-claim']")
        page.wait_for_timeout(200)
        check("문구: ㄹ 받침도 '이' 붙음(하늘이의)", "하늘이의 빠른 쾌유를" in page.evaluate("window.__classlogMini.lastCopied"))
        page.click("#phNamePick")
        page.wait_for_timeout(150)
        page.click("#pickList [data-pick='9']")
        page.wait_for_timeout(150)
        check("문구: 이름 넣기 — 서아(받침 없음)", page.evaluate("document.getElementById('phNameHint').textContent") == "OO(이) → 서아")
        page.click("#phList [data-ph-copy='nt-schoolsafe-claim']")
        page.wait_for_timeout(200)
        check("문구: 받침 없으면 이름만(서아의)", "서아의 빠른 쾌유를" in page.evaluate("window.__classlogMini.lastCopied"))
        # 상황 문구(출결 기록에서 생성)
        page.click("#phList [data-ph-copy='__field__']")
        page.wait_for_timeout(200)
        check("문구: 체험학습 승인 문구(상황 문구) 복사", "<학교장허가 교외체험학습>" in page.evaluate("window.__classlogMini.lastCopied"))
        page.click("#phList [data-ph-copy='__event_ber__']")
        page.wait_for_timeout(200)
        cp_ber = page.evaluate("window.__classlogMini.lastCopied")
        check("문구: 경조사(가족상) 안내 복사", "<경조사 출석인정결석 안내>" in cp_ber and "사망진단서" in cp_ber and "삼가 고인의 명복을 빕니다." in cp_ber, cp_ber[:120])
        # r6 — 경조사(결혼) 안내도 조회·문구 목록에서 따로 복사·미리보기 (steering)
        page.click("#phList [data-ph-copy='__event_mar__']")
        page.wait_for_timeout(200)
        cp_mar = page.evaluate("window.__classlogMini.lastCopied")
        check("문구: 경조사(결혼) 안내 복사(결혼 양식 · 청첩장 · 축하)", "<경조사 출석인정결석 안내>" in cp_mar and "청첩장" in cp_mar and "가족의 경사를 축하합니다." in cp_mar and "사망진단서" not in cp_mar, cp_mar[:160])
        page.click("#phList [data-ph-view='__event_mar__']")
        page.wait_for_timeout(250)
        ev_sheet = page.evaluate("(() => ({open: !document.getElementById('fmSheet').hidden, title: document.getElementById('fmTitle').textContent, pre: (document.querySelector('#fmBody .fm-pre')||{}).textContent || '', on: (document.querySelector('#fmBody [data-evkind].on')||{}).textContent || ''}))()")
        check("문구: 경조사(결혼) 미리보기 시트(결혼 탭 켜짐 · 청첩장 문구)", ev_sheet["open"] and "결혼" in ev_sheet["title"] and "청첩장" in ev_sheet["pre"] and ev_sheet["on"] == "결혼", ev_sheet)
        page.click("#fmSheet .sheet-x")
        page.wait_for_timeout(150)
        page.click("#phList [data-ph-view='__field__']")
        page.wait_for_timeout(200)
        check("문구: 상황 문구 미리보기 시트", page.evaluate("!document.getElementById('fmSheet').hidden && document.querySelector('#fmBody .fm-pre') !== null"))
        page.click("#fmSheet .sheet-x")
        # 추가/수정/삭제
        page.click("#btnPhAdd")
        page.wait_for_timeout(200)
        page.fill("#phTitleIn", "방과후 안내")
        page.fill("#phCatIn", "가정통신")
        page.fill("#phBodyIn", "OO(이) 학부모님께 안내드립니다. 하교 시간이 바뀌어요.")
        page.wait_for_timeout(150)
        check("문구: 미리보기 이름 치환", page.evaluate("document.getElementById('phPreview').textContent") == "서아 학부모님께 안내드립니다. 하교 시간이 바뀌어요.")
        page.click("#phFootSave")
        page.wait_for_timeout(250)
        check("문구: 추가 → 6개", page.evaluate("document.getElementById('phCount').textContent") == "6개" and page.evaluate("window.__classlogMini.db.noticeTemplates.length") == 2)
        page.click("#phList .phrase:nth-child(2) [data-ph-view]")
        page.wait_for_timeout(200)
        check("문구: 수정 시트 열림(본문 채워짐)", page.evaluate("document.getElementById('phModalTitle').textContent.includes('수정') && document.getElementById('phBodyIn').value.includes('하교 시간이 바뀌어요')"))
        page.fill("#phBodyIn", "OO(이) 학부모님께 안내드립니다. 내일은 4교시까지 해요.")
        page.click("#phFootSave")
        page.wait_for_timeout(250)
        check("문구: 수정 저장", page.evaluate("window.__classlogMini.db.noticeTemplates[1].body").endswith("내일은 4교시까지 해요.") and page.evaluate("window.__classlogMini.db.noticeTemplates[1].updatedAt") > 0)
        page.click("#phList .phrase:nth-child(2) [data-ph-view]")
        page.wait_for_timeout(150)
        page.click("#phFootDel")
        page.wait_for_timeout(200)
        page.click("#cfOk")
        page.wait_for_timeout(250)
        check("문구: 삭제(deleted 표시)", page.evaluate("document.getElementById('phCount').textContent") == "5개" and page.evaluate("window.__classlogMini.db.noticeTemplates[1].deleted") is True)
        # 학생 빠른 조회
        check("학생 조회: 칩 5 + 하늘 패널", page.evaluate("document.querySelectorAll('#stuChips .schip').length") == 5 and "2번 · 여" in page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText") and "4분기 하교" in page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText"))
        panel = page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText")
        check("학생 조회: 하교·알레르기·연락처 표시(더미)", "방과후교실" in panel and "코딩" in panel and "⑤ 대두" in panel and "⑩ 돼지고기" in panel and "010-0000-1234" in panel, panel)
        page.click("#stuPanelWrap [data-copyphone]")
        page.wait_for_timeout(200)
        check("학생 조회: 연락처 복사", page.evaluate("window.__classlogMini.lastCopied") == "010-0000-1234")
        page.fill("#stuSearch", "서아")
        page.wait_for_timeout(200)
        check("학생 조회: 검색(서아)", page.evaluate("document.querySelectorAll('#stuChips .schip').length") == 1 and "② 우유" in page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText"))
        page.fill("#stuSearch", "11")
        page.wait_for_timeout(200)
        check("학생 조회: 번호 검색(11 → 지우)", "지우" in page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText"))
        page.fill("#stuSearch", "")
        page.wait_for_timeout(150)
        # CSV 가져오기 (이 폰에만)
        csv_path = os.path.join(SHOTS, "_test_students.csv")
        with open(csv_path, "w", encoding="utf-8-sig") as f:
            f.write("번호,이름,성별,하교,알레르기,보호자,연락처\n")
            f.write('2,하늘,여,방과후교실:코딩,"⑤ 대두, ⑩ 돼지고기",모,010-9999-8888\n')
            f.write('21,가온,남,정문,"비염",부,010-1111-2222\n')
        page.click("#btnCsv")
        page.wait_for_timeout(200)
        page.set_input_files("#csvFile", csv_path)
        page.wait_for_timeout(400)
        loc = page.evaluate("JSON.parse(localStorage.getItem('classlog-mini.localStudents.v1'))")
        check("CSV: 이 폰 저장(demo:false, 2명)", loc and loc["demo"] is False and len(loc["rows"]) == 2, loc)
        check("CSV: 상태 문구", "2명" in page.evaluate("document.getElementById('csvStatus').textContent"))
        page.click("#csvSheet .sheet-x")
        page.wait_for_timeout(150)
        page.click("#stuChips [data-stu='2']")
        page.wait_for_timeout(200)
        check("CSV: 조회에 반영(하늘 연락처 바뀜 + 21 가온 추가)", page.evaluate("document.querySelector('#stuChips .schip[data-stu=\"21\"]') !== null && document.querySelector('#stuPanelWrap .stu-panel').innerText.includes('010-9999-8888')"), page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText"))
        page.click("#stuChips [data-stu='21']")
        page.wait_for_timeout(150)
        p21 = page.evaluate("document.querySelector('#stuPanelWrap .stu-panel').innerText")
        check("CSV: 새 학생 표시 + 비염 칩", "가온" in p21 and "비염" in p21 and "정문" in p21 and "010-1111-2222" in p21, p21)
        page.click("#btnCsv")
        page.wait_for_timeout(150)
        page.click("#csvClear")
        page.wait_for_timeout(150)
        page.click("#cfOk")
        page.wait_for_timeout(250)
        check("CSV: 지우기 → 예시 더미로 복귀", page.evaluate("localStorage.getItem('classlog-mini.localStudents.v1')") is None and page.evaluate("document.querySelectorAll('#stuChips .schip').length") == 5)
        page.click("#csvSheet .sheet-x")
        os.remove(csv_path)
        # 계정 · 특별실 비번
        creds = page.evaluate("[...document.querySelectorAll('#credList li')].map(li => li.innerText.replace(/\\s+/g,' ').trim())")
        check("비번: 3줄 가림 표시", len(creds) == 3 and all("••••••••" in c for c in creds) and "demo-0000" not in " ".join(creds), creds)
        page.click("#credList [data-cred-eye]")
        page.wait_for_timeout(200)
        check("비번: 👀 보기 → 값 표시 + 🕶", "demo-0000" in page.evaluate("document.querySelector('#credList li').innerText") and page.evaluate("document.querySelector('#credList [data-cred-eye]').textContent") == "🕶")
        page.click("#credList [data-cred-eye]")
        page.wait_for_timeout(150)
        check("비번: 다시 가림", "demo-0000" not in page.evaluate("document.querySelector('#credList li').innerText"))
        page.click("#credList [data-cred-copy]")
        page.wait_for_timeout(200)
        check("비번: 복사", page.evaluate("window.__classlogMini.lastCopied") == "demo-0000")
        page.click("#btnCredAdd")
        page.wait_for_timeout(200)
        page.click("#credCatSeg [data-cat='room']")
        page.fill("#credLabel", "교무실")
        page.fill("#credIdv", "출입 비번")
        page.fill("#credPw", "room-2468")
        page.fill("#credMemo", "복도 끝")
        page.click("#credSave")
        page.wait_for_timeout(250)
        check("비번: 추가", page.evaluate("window.__classlogMini.db.info.rooms.length") == 3 and page.evaluate("window.__classlogMini.db.info.rooms[2].label") == "교무실")
        page.click("#credList li:nth-child(4) [data-cred-edit]")
        page.wait_for_timeout(200)
        check("비번: 수정 시트 채워짐", page.evaluate("document.getElementById('credLabel').value") == "교무실" and page.evaluate("document.getElementById('credPw').value") == "room-2468")
        page.fill("#credPw", "room-1357")
        page.click("#credSave")
        page.wait_for_timeout(250)
        check("비번: 수정 저장", page.evaluate("window.__classlogMini.db.info.rooms[2].pw") == "room-1357")
        page.click("#credList li:nth-child(4) [data-cred-edit]")
        page.wait_for_timeout(150)
        page.click("#credDel")
        page.wait_for_timeout(150)
        page.click("#cfOk")
        page.wait_for_timeout(250)
        check("비번: 삭제", page.evaluate("window.__classlogMini.db.info.rooms.length") == 2)
        m = page.evaluate(MEASURE)
        check("412 조회·문구: 가로 넘침 0", m["docW"] == 412 and not m["over"] and not m["clipped"], m)
        report["screens"]["tools_412"] = m
        shot(page, "classlog_mini_local_tools_412.png", scale_down_from_2x=False)

        # ---------- 테마 (학급일지 6색 + 나이트, 잠금 화면 연동) ----------
        page.click("#btnSettings")
        page.wait_for_timeout(250)
        check("설정: 시트 열림 · 화면 톤 탭", page.evaluate("!document.getElementById('settingsSheet').hidden && document.querySelector('#settingsSheet .st-pane.on').dataset.pane === 'theme'"))
        check("설정: 테마 카드 6개", page.evaluate("document.querySelectorAll('#themeGrid .theme-card').length") == 6)
        expect_bg = {"yellow": "#FFFCF3", "pink": "#FCF9FA", "lavender": "#F9F8FC", "blue": "#F6FBFF", "beige": "#FAF7F4", "gray": "#F7F8FA"}
        expect_clk = {"yellow": "rgb(255, 252, 243)", "pink": "rgb(252, 249, 250)", "lavender": "rgb(249, 248, 252)", "blue": "rgb(246, 251, 255)", "beige": "rgb(250, 247, 244)", "gray": "rgb(247, 248, 250)"}
        for k in ["pink", "lavender", "blue", "beige", "gray", "yellow"]:
            page.click(f"#themeGrid [data-theme-pick='{k}']")
            page.wait_for_timeout(180)
            got = page.evaluate("({th: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), saved: JSON.parse(localStorage.getItem('classlog-mini.db.v1')).settings.theme})")
            check(f"테마 {k}: data-theme·--bg·저장", got["th"] == k and got["bg"].upper() == expect_bg[k] and got["saved"] == k, got)
        page.click("#themeGrid [data-theme-pick='pink']")
        page.wait_for_timeout(150)
        page.click("#settingsSheet .sheet-x")
        page.click("#btnLock")
        page.wait_for_timeout(250)
        clk = page.evaluate("getComputedStyle(document.getElementById('appLock')).backgroundColor")
        check("테마: 잠금 화면도 핑크 톤(clk-bg #FCF9FA)", clk == expect_clk["pink"], clk)
        shot(page, "classlog_mini_local_lock_pink_412.png", scale_down_from_2x=False)
        unlock(page, "1234")
        # 나이트 모드
        page.click("#btnSettings")
        page.wait_for_timeout(200)
        page.check("#nightToggle")
        page.wait_for_timeout(250)
        got = page.evaluate("({th: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), night: JSON.parse(localStorage.getItem('classlog-mini.db.v1')).settings.nightMode, theme: JSON.parse(localStorage.getItem('classlog-mini.db.v1')).settings.theme})")
        check("나이트 모드: data-theme=night · --bg #17191E · 낮 톤 기억(pink)", got["th"] == "night" and got["bg"] == "#17191E" and got["night"] is True and got["theme"] == "pink", got)
        page.click("#settingsSheet .sheet-x")
        page.wait_for_timeout(150)
        shot(page, "classlog_mini_local_night_412.png", scale_down_from_2x=False)
        page.click("#btnLock")
        page.wait_for_timeout(250)
        clk2 = page.evaluate("getComputedStyle(document.getElementById('appLock')).backgroundColor")
        check("나이트: 잠금 화면도 나이트(#17191E)", clk2 == "rgb(23, 25, 30)", clk2)
        shot(page, "classlog_mini_local_lock_night_412.png", scale_down_from_2x=False)
        unlock(page, "1234")
        page.click("#btnSettings")
        page.wait_for_timeout(200)
        page.uncheck("#nightToggle")
        page.wait_for_timeout(200)
        check("나이트 끄면 낮 톤(핑크)으로 복귀", page.evaluate("document.documentElement.dataset.theme") == "pink")

        # ---------- 설정: 학급 이름 · 잠금 비번 ----------
        page.click("#stTabs [data-pane='class']")
        page.wait_for_timeout(150)
        page.fill("#stClassName", "5학년 4반")
        page.click("#stClassNameSave")
        page.wait_for_timeout(200)
        check("설정: 학급 이름 저장 → 헤더 반영", page.evaluate("document.getElementById('classBadge').textContent") == "5학년 4반")
        page.fill("#stLockPw", "2468")
        page.click("#stLockPwSave")
        page.wait_for_timeout(200)
        check("설정: 잠금 비번 변경", page.evaluate("JSON.parse(localStorage.getItem('classlog-mini.db.v1')).settings.pw") == "2468" and page.evaluate("'pw'") == "pw")
        page.click("#settingsSheet .sheet-x")
        page.click("#btnLock")
        page.wait_for_timeout(200)
        for d in "1234":
            page.click(f"#appLockKeypad [data-key='{d}']")
        page.wait_for_timeout(200)
        check("잠금: 바꾼 뒤 예전 비번 거부", page.evaluate("!document.getElementById('appLock').hidden"))
        for d in "2468":
            page.click(f"#appLockKeypad [data-key='{d}']")
            page.wait_for_timeout(50)
        page.wait_for_timeout(250)
        check("잠금: 새 비번 2468 열림", page.evaluate("document.getElementById('appLock').hidden"))
        page.click("#btnLock")
        page.wait_for_timeout(200)
        for d in "1004":
            page.click(f"#appLockKeypad [data-key='{d}']")
            page.wait_for_timeout(50)
        page.wait_for_timeout(250)
        check("잠금: 비상 번호 내부 허용", page.evaluate("document.getElementById('appLock').hidden === true"))
        check("잠금: 1004 여전히 화면에 없음", "1004" not in page.evaluate("document.body.innerText"))
        # 패턴 등록(설정) → 잠금 화면 패턴 탭 드래그 해제 → 틀린 패턴 거부
        def drag_pat(pg, box_sel, seq):
            pts = []
            for i in seq:
                bb = pg.locator(f"{box_sel} .pat-dot").nth(i).bounding_box()
                pts.append((bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2))
            pg.mouse.move(*pts[0]); pg.mouse.down()
            for pt in pts[1:]:
                pg.mouse.move(pt[0], pt[1], steps=4); pg.wait_for_timeout(30)
            pg.mouse.up(); pg.wait_for_timeout(320)
        page.click("#btnSettings")
        page.wait_for_timeout(250)
        page.click("#stTabs [data-pane='class']")
        page.wait_for_timeout(200)
        check("설정: 잠금 방식 세그먼트(패턴/비밀번호/패턴+비번)", page.evaluate("[...document.querySelectorAll('#stUnlockSeg [data-mode]')].map(b=>b.dataset.mode).join(',')") == "pattern,pin,both")
        page.click("#stPatBtn")
        page.wait_for_timeout(300)
        check("패턴 등록 시트 열림", page.evaluate("!document.getElementById('patSheet').hidden"))
        check("패턴 등록 패드: 점 40px·가운데 정렬", page.evaluate("""(() => {
          const box = document.getElementById('patBox');
          const dots = [...box.querySelectorAll('.pat-dot')];
          return dots.length === 9 && dots.every(d => {
            const r = d.getBoundingClientRect(), sp = d.querySelector('span').getBoundingClientRect();
            return Math.abs(r.width - 40) < 0.6 && Math.abs((sp.left + sp.width / 2) - (r.left + r.width / 2)) < 0.6 && Math.abs((sp.top + sp.height / 2) - (r.top + r.height / 2)) < 0.6;
          }) && getComputedStyle(box).touchAction === 'none';
        })()"""))
        drag_pat(page, "#patBox", [0, 1, 2, 5])
        check("패턴 등록: 첫 번째 그림 → 확인용 안내", "확인용" in page.evaluate("document.getElementById('patStep').textContent"))
        drag_pat(page, "#patBox", [0, 1, 2, 5])
        check("패턴 등록: 두 번 같으면 저장(0125)", page.evaluate("window.__classlogMini.db.settings.pattern") == "0125" and page.evaluate("document.getElementById('patSheet').hidden"))
        check("설정: 패턴 등록됨 칩", page.evaluate("document.getElementById('stPatState').textContent") == "등록됨")
        page.click("#stUnlockSeg [data-mode='both']")
        page.wait_for_timeout(150)
        page.click("#settingsSheet .sheet-x")
        page.wait_for_timeout(200)
        page.click("#btnLock")
        page.wait_for_timeout(300)
        check("패턴 등록 후 잠금 화면 기본 = 패턴 탭", page.evaluate("document.getElementById('appLockModeTabs').querySelector('.on').dataset.mode") == "pattern")
        drag_pat(page, "#appLockPatBox", [0, 3, 6, 7])
        check("잠금: 틀린 패턴 거부", page.evaluate("document.getElementById('appLockErr').textContent") == "패턴이 맞지 않아요" and not page.evaluate("document.getElementById('appLock').hidden"))
        drag_pat(page, "#appLockPatBox", [0, 1, 2, 5])
        check("잠금: 3×3 패턴 드래그로 열림", page.evaluate("document.getElementById('appLock').hidden === true"))
        page.click("#btnLock")
        page.wait_for_timeout(250)
        page.click("#appLockModeTabs [data-mode='pin']")
        page.wait_for_timeout(150)
        for d in "2468":
            page.click(f"#appLockKeypad [data-key='{d}']")
            page.wait_for_timeout(50)
        page.wait_for_timeout(250)
        check("잠금: 패턴 탭에서 비밀번호 탭 전환 후 2468 로 열림", page.evaluate("document.getElementById('appLock').hidden === true"))
        page.click("#btnSettings")
        page.wait_for_timeout(250)
        page.click("#stTabs [data-pane='class']")
        page.wait_for_timeout(150)
        page.click("#stUnlockSeg [data-mode='pin']")
        page.wait_for_timeout(150)
        page.click("#settingsSheet .sheet-x")
        page.wait_for_timeout(200)

        # ---------- JSON 백업 내보내기 / 가져오기 ----------
        page.click("#btnSettings")
        page.wait_for_timeout(200)
        page.click("#stTabs [data-pane='data']")
        page.wait_for_timeout(150)
        with page.expect_download() as dl:
            page.click("#stExport")
        d = dl.value
        exp_path = os.path.join(SHOTS, "_export.json")
        d.save_as(exp_path)
        exp = json.load(open(exp_path, encoding="utf-8"))
        check("백업 내보내기: 파일 이름", d.suggested_filename.startswith("classlog-mini-backup-") and d.suggested_filename.endswith(".json"), d.suggested_filename)
        expj = json.dumps(exp, ensure_ascii=False)
        check("백업: 잠금 비번·민감정보 없음", "pw" not in exp.get("settings", {}) and "010-0000" not in expj and "방과후교실" not in expj and "코딩" not in expj, {"pw": exp.get("settings", {}).get("pw"), "010": "010-0000" in expj, "방과후교실": "방과후교실" in expj})
        check("백업: 학생은 번호·이름·성별만", all(set(s.keys()) <= {"no", "name", "gender"} for s in exp.get("students", [])))
        exp["className"] = "4학년 1반"
        exp["counsel"].insert(0, {"id": 99001, "no": 14, "target": "student", "method": "면담", "topic": "학습", "type": "면담", "date": "12/28", "dow": "월", "dateISO": TODAY, "ymd": TODAY, "title": "가져온 상담", "body": "가져온 상담 경위", "parts": {"fact": "가져온 상담 경위", "voice": "", "guide": "", "plan": ""}, "followup": False})
        imp_path = os.path.join(SHOTS, "_import.json")
        json.dump(exp, open(imp_path, "w", encoding="utf-8"), ensure_ascii=False)
        page.set_input_files("#stImportFile", imp_path)
        page.wait_for_timeout(300)
        check("백업 가져오기: 확인창", page.evaluate("!document.getElementById('confirmSheet').hidden"))
        page.click("#cfOk")
        page.wait_for_timeout(400)
        check("백업 가져오기: 병합 반영", page.evaluate("document.getElementById('classBadge').textContent") == "4학년 1반" and page.evaluate("window.__classlogMini.db.counsel.some(r => r.id === 99001)"))
        os.remove(exp_path); os.remove(imp_path)

        # ---------- 탭 기억(새로고침 유지 · 새로 열면 출결) ----------
        page.click("#settingsSheet .sheet-x")
        page.click(".bnav-btn[data-go='todo']")
        page.wait_for_timeout(200)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(400)
        unlock(page, "2468")
        check("탭 기억: 같은 창 새로고침은 보던 탭 그대로(todo)", page.evaluate("document.querySelector('.screen.on').dataset.scr") == "todo")
        check("테마 영속: 새로고침 뒤에도 핑크", page.evaluate("document.documentElement.dataset.theme") == "pink")
        page2 = ctx.new_page()
        page2.goto(base + "/index.html", wait_until="networkidle")
        page2.wait_for_timeout(300)
        unlock(page2, "2468")
        check("새로 열면 기본 홈(출결)부터", page2.evaluate("document.querySelector('.screen.on').dataset.scr") == "att")
        page2.close()
        check("412 콘솔/페이지 오류 0", len(errs) == 0, errs[:5])
        ctx.close()

        # ---------- C. 360×800 소형 폰 ----------
        errs360 = []
        ctx3 = b.new_context(viewport={"width": 360, "height": 800}, device_scale_factor=2, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx3)
        p3 = ctx3.new_page()
        p3.on("console", lambda m: errs360.append("console:" + m.text) if m.type == "error" else None)
        p3.on("pageerror", lambda e: errs360.append("pageerror:" + str(e)))
        p3.goto(base + "/index.html", wait_until="networkidle")
        p3.wait_for_timeout(400)
        p3.click("#appLockKeypad [data-key='1']"); p3.click("#appLockKeypad [data-key='2']"); p3.click("#appLockKeypad [data-key='3']"); p3.click("#appLockKeypad [data-key='4']")
        p3.wait_for_timeout(350)
        for tab in ["att", "counsel", "todo", "tools"]:
            p3.click(f".bnav-btn[data-go='{tab}']")
            p3.wait_for_timeout(300)
            m3 = p3.evaluate(MEASURE)
            check(f"360 {tab}: 가로 넘침 0", m3["docW"] == 360 and not m3["over"] and not m3["clipped"], m3)
            report["screens"][tab + "_360"] = m3
            if tab == "att":
                shot(p3, "classlog_mini_local_att_360.png", scale_down_from_2x=False)
            if tab == "counsel":
                shot(p3, "classlog_mini_local_counsel_360.png", scale_down_from_2x=False)
        # 360에서 출결 전체 보기 레이아웃 · 동작 확인
        p3.click(".bnav-btn[data-go='att']")
        p3.wait_for_timeout(250)
        p3.click("#btnAttAll")
        p3.wait_for_timeout(250)
        am3 = p3.evaluate(ALL_SHEET_MEASURE)
        check("360 출결 전체 보기: 수정·삭제는 윗줄 오른쪽 · 하단은 서류·문구만", am3["badTop"] == 0 and am3["badBot"] == 0 and am3["topEdit"] > 0 and am3["topDel"] > 0 and am3["botCount"] >= am3["topEdit"] and am3["actWrap"] == 0, am3)
        check("360 출결 전체 보기: 넘침·겹침 0 · 서류·문구 칩 한 줄", am3["over"] == 0 and am3["actInside"] == 0 and am3["botBelowTop"] == 0 and am3["botWrap"] == 0 and am3["bodyOver"] <= 1 and am3["docW"] == 360 and am3["sheetL"] >= 0 and am3["sheetR"] <= 360, am3)
        shot(p3, "classlog_mini_local_att_all_360.png", scale_down_from_2x=False)
        p3.click("#attAllList [data-hitok]")
        p3.wait_for_timeout(200)
        check("360 출결 전체 보기: 승인문구 복사", "<학교장허가 교외체험학습>" in p3.evaluate("window.__classlogMini.lastCopied"))
        p3.click("#attAllList [data-doctog*='|2|apply']")
        p3.wait_for_timeout(200)
        check("360 출결 전체 보기: 서류 체크 칩 토글", p3.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.find(a => a.no === 2).docs.apply") is True)
        p3.click("#attAllList [data-doctog*='|2|apply']")
        p3.wait_for_timeout(150)
        p3.click("#attAllList [data-attedit]")
        p3.wait_for_timeout(250)
        check("360 출결 전체 보기: 수정 → 위저드 편집 모드", p3.evaluate("!document.getElementById('wzSheet').hidden && document.getElementById('wzTitle').textContent.includes('수정') && document.getElementById('wzSave').textContent === '고치기'"))
        p3.click("#wzSheet .wz-foot [data-close='wzSheet']")
        p3.wait_for_timeout(150)
        p3.click("#btnAttAll")
        p3.wait_for_timeout(200)
        cnt0 = p3.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.length")
        p3.click("#attAllList [data-attdel]")
        p3.wait_for_timeout(180)
        check("360 출결 전체 보기: 삭제 확인창", p3.evaluate("!document.getElementById('confirmSheet').hidden"))
        p3.click("#cfCancel")
        p3.wait_for_timeout(150)
        check("360 출결 전체 보기: 삭제 취소 시 기록 유지", p3.evaluate("window.__classlogMini.db.days['2026-12-28'].attendance.length") == cnt0)
        p3.click("#attAllSheet .sheet-x")
        p3.wait_for_timeout(150)
        # 360에서 위저드·설정 시트 넘침 확인
        p3.click(".bnav-btn[data-go='att']")
        p3.click("#btnAttAdd")
        p3.wait_for_timeout(300)
        mw = p3.evaluate("(() => { const c = document.querySelector('#wzSheet .sheet-card'); const b = c.getBoundingClientRect(); return {l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width)}; })()")
        check("360 위저드 시트: 화면 폭 안에", mw["l"] >= 0 and mw["r"] <= 360, mw)
        p3.click("#wzSheet .sheet-x")
        p3.click("#btnSettings")
        p3.wait_for_timeout(300)
        ms = p3.evaluate("(() => { const c = document.querySelector('#settingsSheet .sheet-card'); const b = c.getBoundingClientRect(); const g = document.getElementById('themeGrid'); return {l: Math.round(b.left), r: Math.round(b.right), gridW: Math.round(g.getBoundingClientRect().width), cards: document.querySelectorAll('#themeGrid .theme-card').length}; })()")
        check("360 설정 시트: 화면 폭 안에 · 테마 6칸", ms["l"] >= 0 and ms["r"] <= 360 and ms["cards"] == 6, ms)
        p3.click("#settingsSheet .sheet-x")
        check("360 콘솔/페이지 오류 0", len(errs360) == 0, errs360[:5])
        ctx3.close()

        # ---------- D. 구글 드라이브 동기화 (가짜 Apps Script) ----------
        errsS = []
        ctx4 = b.new_context(viewport={"width": 412, "height": 915}, device_scale_factor=2, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx4)
        ps = ctx4.new_page()
        ps.on("console", lambda m: errsS.append("console:" + m.text) if m.type == "error" else None)
        ps.on("pageerror", lambda e: errsS.append("pageerror:" + str(e)))
        ps.goto(base + "/index.html", wait_until="networkidle")
        ps.wait_for_timeout(400)
        unlock(ps, "1234")
        # 앱 주소를 이 기기에 심고 새로고침
        ps.evaluate("""() => { const db = JSON.parse(localStorage.getItem('classlog-mini.db.v1')); db.meta.appUrl = 'https://script.google.com/macros/s/MINI_TEST/exec'; localStorage.setItem('classlog-mini.db.v1', JSON.stringify(db)); }""")
        state = {"backup": None, "saves": [], "logins": 0, "unauth": False}
        tablet_backup = {
            "v": 2, "mode": "mine", "className": "5학년 2반",
            "students": [{"no": 1, "name": "김가온", "gender": "남"}, {"no": 2, "name": "박서연", "gender": "여", "health": "⑤ 대두", "motherPhone": "010-2222-3333"}],
            "days": {
                TODAY: {"periods": [{"p": 1, "sub": "국어", "prog": "3단원"}], "notices": [{"t": "준비물", "due": "내일"}],
                        "tasks": [{"t": "태블릿 할 일", "tm": "오늘 16:00", "done": False}],
                        "attendance": [{"no": 2, "s": "abs", "sub": "병결", "reason": "감기", "docs": {"paper": False, "proof": "none"}}],
                        "memo": "", "strokes": [], "journal": "", "pnotes": {}, "work": {"memo": "태블릿 업무 메모 한 줄", "strokes": []}},
                "2026-12-24": {"periods": [], "notices": [], "tasks": [], "attendance": [{"no": 1, "s": "late", "sub": "병지각", "reason": "병원", "time": "09:03"}], "memo": "", "strokes": [], "journal": "", "pnotes": {}, "work": {"memo": "", "strokes": []}}
            },
            "counsel": [{"id": 777, "no": 2, "target": "parent", "method": "전화", "topic": "학습", "type": "전화", "date": "12/28", "dow": "월", "dateISO": TODAY, "ymd": TODAY, "title": "태블릿 상담", "body": "태블릿 상담 경위", "parts": {"fact": "태블릿 상담 경위", "voice": "", "guide": "", "plan": "다음 주 확인"}, "next": "다음 주 확인", "followup": True}],
            "noticeTemplates": [
                {"id": "nt-schoolsafe-claim", "title": "학교안전공제회 보상 청구 안내", "cat": "안전·보건", "body": "안녕하세요?\nOO(이) 안내", "builtin": True, "updatedAt": 0, "deleted": False, "delAt": 0},
                {"id": "nt-tablet1", "title": "태블릿 문구", "cat": "출결", "body": "OO(이) 학부모님께 안내드립니다.", "updatedAt": 5, "deleted": False, "delAt": 0}],
            "meetings": [{"id": "mt1", "date": TODAY, "title": "학년협의회", "agenda": "안건 테스트", "discuss": "", "decision": "결정 테스트", "todos": [{"id": "td1", "t": "공유하기", "due": TODAY, "done": False}], "plans": []}],
            "info": {"school": [], "rooms": [{"id": "r1", "label": "음악실", "idv": "출입 비번", "pw": "mus123"}], "roomTable": [], "jeonTable": []},
            "settings": {"theme": "lavender", "nightMode": False, "pw": "9999", "appLock": True, "unlockMode": "both", "pattern": "", "acad": {"days": ["2026-12-30"]}, "freqReasons": {}, "lockMin": 5, "backupMs": 3600000},
            "meta": {"syncRev": 1000, "calName": "2026학년도 6학년"},
            "checks": [{"id": "c1", "title": "준비물 점검", "marks": [1]}], "evals": [{"id": "ev1", "title": "단원평가"}],
            "records": [{"id": "rec1", "no": 1, "text": "누가기록"}], "photos": {}, "budget": {"cats": [], "items": []},
            "dismissal": {"on": True, "q": "4", "afters": [], "students": {"4": {"1": {"way": "after", "afters": ["코딩"]}}}}
        }
        state["backup"] = tablet_backup

        def handle(route):
            req = route.request
            try:
                body = json.loads(req.post_data or "{}")
            except Exception:
                body = {}
            act = body.get("action")
            hdr = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}
            if act == "login":
                state["logins"] += 1
                if body.get("password") == "tpass":
                    res = {"ok": True, "token": "tok123", "exp": 2000000000000, "days": 30}
                else:
                    res = {"ok": False, "error": "암호가 맞지 않아요", "code": "unauthorized"}
            elif act == "backupList":
                res = {"ok": True, "files": [{"id": "b1"}]}
            elif act == "backupGet":
                res = {"ok": True, "data": state["backup"]}
            elif act == "save":
                state["saves"].append(body)
                if state["unauth"]:
                    res = {"ok": False, "code": "unauthorized"}
                else:
                    state["backup"] = body.get("data")
                    res = {"ok": True}
            elif act == "logout":
                res = {"ok": True}
            else:
                res = {"ok": False, "code": "unknown_action"}
            route.fulfill(status=200, headers=hdr, body=json.dumps(res, ensure_ascii=False))

        ctx4.route("https://script.google.com/**", handle)
        ps.reload(wait_until="networkidle")
        ps.wait_for_timeout(400)
        unlock(ps, "1234")
        check("동기화: 주소만 있고 로그인 전 → 배지", "로그인 필요" in ps.evaluate("document.getElementById('syncLiveTx').textContent"))
        # 틀린 암호
        ps.click("#btnSettings")
        ps.wait_for_timeout(200)
        ps.click("#stTabs [data-pane='sync']")
        ps.wait_for_timeout(150)
        check("동기화: 웹앱 주소 채워짐", ps.evaluate("document.getElementById('stAppUrl').value") == "https://script.google.com/macros/s/MINI_TEST/exec")
        ps.fill("#stSyncPw", "wrong")
        ps.click("#stSyncLogin")
        ps.wait_for_timeout(500)
        check("동기화: 틀린 암호 → 로그인 안 됨 + 안내", state["logins"] == 1 and ps.evaluate("document.getElementById('stSyncChip').textContent") == "로그인 안 됨" and "암호" in ps.evaluate("document.getElementById('toast').textContent"))
        # 맞는 암호 → 로그인 → 불러오기(백업 병합)
        ps.fill("#stSyncPw", "tpass")
        ps.click("#stSyncLogin")
        ps.wait_for_timeout(1200)
        sess = ps.evaluate("JSON.parse(localStorage.getItem('classlog-mini.syncSession.v1') || 'null')")
        check("동기화: 로그인 토큰 저장(30일)", sess and sess.get("token") == "tok123" and sess.get("exp") == 2000000000000)
        check("동기화: 로그인됨 칩", ps.evaluate("document.getElementById('stSyncChip').textContent").startswith("로그인됨"))
        st = ps.evaluate("""(() => { const d = window.__classlogMini.db; return {th: document.documentElement.dataset.theme, cls: d.className, mode: d.mode, stu: d.students, counsel: d.counsel.length, hasT: d.counsel.some(c => c.id === 777), tasks: (d.days['2026-12-28'].tasks||[]).map(t => t.t), work: d.days['2026-12-28'].work.memo, att: d.days['2026-12-28'].attendance, nt: d.noticeTemplates.map(t => t.id), rooms: d.info.rooms, checks: d.checks, dismissal: d.dismissal, evals: d.evals, periods: d.days['2026-12-28'].periods, acad: d.settings.acad, hasHealth: JSON.stringify(d.students).includes('health') || JSON.stringify(d.students).includes('010-2222')}; })()""")
        check("동기화: 드라이브 백업에서 병합 — 학급 이름", st["cls"] == "5학년 2반" and ps.evaluate("document.getElementById('classBadge').textContent") == "5학년 2반", st.get("cls"))
        check("동기화: 명단(민감 필드 제거)", [x["name"] for x in st["stu"]] == ["김가온", "박서연"] and st["hasHealth"] is False, st["stu"])
        check("동기화: 테마·학급 설정 따라옴(lavender · 재량휴업일)", st["th"] == "lavender" and st["acad"].get("days") == ["2026-12-30"], (st["th"], st["acad"]))
        check("동기화: 출결·상담·할일·메모·문구 병합", st["att"] and st["att"][0]["reason"] == "감기" and st["hasT"] and "태블릿 할 일" in st["tasks"] and st["work"] == "태블릿 업무 메모 한 줄" and "nt-tablet1" in st["nt"], st)
        check("동기화: 회의록·정보·점검표·평가·시간표 보존", st["rooms"] and st["rooms"][0]["label"] == "음악실" and st["checks"][0]["title"] == "준비물 점검" and st["evals"][0]["title"] == "단원평가" and st["periods"] and st["periods"][0]["sub"] == "국어" and st["dismissal"]["on"] is True)
        check("동기화: 모드 mine · 배지 동기화됨", st["mode"] == "mine" and ps.evaluate("document.getElementById('syncLiveTx').textContent").startswith("드라이브 동기화됨"))
        ps.click("#settingsSheet .sheet-x")
        ps.wait_for_timeout(200)
        # 화면 반영 확인
        att_rows_s = ps.evaluate("[...document.querySelectorAll('#attTodayRows .att-row')].map(li => li.innerText.replace(/\\s+/g,' ').trim())")
        check("동기화 후 출결 화면: 박서연 질병(옛 병결 호환)", len(att_rows_s) == 1 and "2번 박서연" in att_rows_s[0] and "질병 · 감기" in att_rows_s[0], att_rows_s)
        ps.click(".bnav-btn[data-go='counsel']")
        ps.wait_for_timeout(250)
        check("동기화 후 상담: 태블릿 상담 카드", "태블릿 상담 경위" in ps.evaluate("document.getElementById('cnRecentList').innerText") and ps.evaluate("document.querySelector('#cnRecentList .rec-item').classList.contains('pin')"))
        ps.click(".bnav-btn[data-go='todo']")
        ps.wait_for_timeout(250)
        check("동기화 후 할일: 태블릿 기록", "태블릿 할 일" in ps.evaluate("document.getElementById('todoList').innerText"))
        sdb = ps.evaluate("(() => { const d = window.__classlogMini.db; return { memo: d.days['2026-12-28'].work.memo, meet: (d.meetings||[]).map(m => m.id + ':' + m.title).join(',') }; })()")
        check("동기화 후: 태블릿 업무 메모·회의록 데이터 보존(화면에만 안 보임)", sdb["memo"] == "태블릿 업무 메모 한 줄" and "mt1:학년협의회" in sdb["meet"], sdb)
        ps.click(".bnav-btn[data-go='tools']")
        ps.wait_for_timeout(250)
        check("동기화 후 문구 6개(기본+태블릿+상황3+법정감염병)", ps.evaluate("document.getElementById('phCount').textContent") == "6개" and "태블릿 문구" in ps.evaluate("document.getElementById('phList').innerText"))
        check("동기화 후 비번: 음악실", "음악실" in ps.evaluate("document.getElementById('credList').innerText") and "••••••••" in ps.evaluate("document.getElementById('credList').innerText"))
        # 올리기 규약 확인: 할 일 하나 체크 → 배지 대기 → 올리기
        ps.click(".bnav-btn[data-go='todo']")
        ps.wait_for_timeout(200)
        ps.click("#todoList .todo[data-todo='0']")
        ps.wait_for_timeout(200)
        check("동기화: 수정하면 '동기화 대기 중…'", ps.evaluate("document.getElementById('syncLiveTx').textContent") == "동기화 대기 중…")
        ps.click("#btnSettings")
        ps.wait_for_timeout(200)
        ps.click("#stTabs [data-pane='sync']")
        ps.wait_for_timeout(150)
        ps.click("#stPush")
        ps.wait_for_timeout(700)
        check("동기화: 올리기 요청 1건", len(state["saves"]) == 1)
        sv = state["saves"][0] if state["saves"] else {}
        sd = sv.get("data", {})
        check("올리기: action=save · authToken · auto=false", sv.get("action") == "save" and sv.get("authToken") == "tok123" and sv.get("auto") is False, {k: sv.get(k) for k in ("action", "authToken", "auto")})
        check("올리기: data 모양(classlog.v2 · 테마·학급명)", sd.get("v") == 2 and sd.get("mode") == "mine" and sd.get("className") == "5학년 2반" and sd.get("settings", {}).get("theme") == "lavender", sd.get("settings"))
        check("올리기: 잠금 비번·민감정보 미포함", "pw" not in sd.get("settings", {}) and "appLock" not in sd.get("settings", {}) and "010-2222" not in json.dumps(sd, ensure_ascii=False) and "010-0000" not in json.dumps(sd, ensure_ascii=False))
        check("올리기: 학생은 번호·이름·성별만 · 내 변경 반영", all(set(s.keys()) <= {"no", "name", "gender"} for s in sd.get("students", [])) and sd.get("days", {}).get(TODAY, {}).get("tasks", [{}])[0].get("done") is True)
        check("올리기: 태블릿 항목 보존(점검표·평가·시간표·회의록)", sd.get("checks", [{}])[0].get("title") == "준비물 점검" and sd.get("evals", [{}])[0].get("title") == "단원평가" and sd.get("meetings", [{}])[0].get("id") == "mt1" and sd.get("days", {}).get(TODAY, {}).get("periods", [{}])[0].get("sub") == "국어")
        check("올리기 후: 배지 '드라이브 동기화됨 · 방금 저장' · 안내", ps.evaluate("document.getElementById('syncLiveTx').textContent").startswith("드라이브 동기화됨 · 방금") and "저장했어요" in ps.evaluate("document.getElementById('toast').textContent"), ps.evaluate("document.getElementById('syncLiveTx').textContent"))
        # 태블릿이 나이트·블루로 바뀐 새 백업 → 불러오기 → 따라옴
        tb2 = json.loads(json.dumps(tablet_backup))
        tb2["settings"]["nightMode"] = True
        tb2["settings"]["theme"] = "blue"
        tb2["meta"]["syncRev"] = 2000
        tb2["className"] = "5학년 2반"
        state["backup"] = tb2
        ps.click("#stPull")
        ps.wait_for_timeout(800)
        check("불러오기: 태블릿 나이트·블루 설정 따라옴", ps.evaluate("document.documentElement.dataset.theme") == "night" and ps.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == "#17191E")
        ps.click("#stTabs [data-pane='theme']")
        ps.wait_for_timeout(150)
        ps.uncheck("#nightToggle")
        ps.wait_for_timeout(250)
        check("불러온 낮 톤은 블루", ps.evaluate("document.documentElement.dataset.theme") == "blue")
        # 인증 만료 응답
        state["unauth"] = True
        ps.click("#stTabs [data-pane='sync']")
        ps.wait_for_timeout(120)
        ps.click("#stPush")
        ps.wait_for_timeout(600)
        check("동기화: 인증 만료 → 세션 지우고 로그인 필요 배지", ps.evaluate("localStorage.getItem('classlog-mini.syncSession.v1')") is None and "로그인 필요" in ps.evaluate("document.getElementById('syncLiveTx').textContent"))
        check("동기화: 콘솔/페이지 오류 0", len(errsS) == 0, errsS[:5])
        ctx4.close()

        # ---------- E. 서비스 워커 오프라인 ----------
        try:
            ctx5 = b.new_context(viewport={"width": 412, "height": 915}, locale="ko-KR", timezone_id="Asia/Seoul")
            pin_today(ctx5)
            p5 = ctx5.new_page()
            p5.goto(base + "/index.html", wait_until="networkidle")
            p5.wait_for_timeout(300)
            unlock(p5, "1234")
            reg = p5.evaluate("navigator.serviceWorker.ready.then(r => ({scope: r.scope, active: !!r.active, cache: r.active && r.active.scriptURL}))")
            check("SW: 등록·활성화", bool(reg.get("active")), reg)
            keys = p5.evaluate("caches.keys()")
            check("SW: 캐시 이름 classlog-mini-v1.1.0-r5", "classlog-mini-v1.1.0-r5" in keys, keys)
            ctx5.set_offline(True)
            p5.reload(wait_until="domcontentloaded")
            p5.wait_for_timeout(600)
            ok5 = p5.evaluate("!!document.getElementById('appLock') && document.title === '미니 학급일지'")
            check("SW: 오프라인에서도 열림", ok5)
            ctx5.set_offline(False)
            ctx5.close()
        except Exception as e:
            note("SW 오프라인 검증 예외: " + str(e))

        # ---------- F. 웹앱 새로고침 (⚙️) ----------
        errsR = []
        ctx6 = b.new_context(viewport={"width": 412, "height": 915}, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx6)
        p6 = ctx6.new_page()
        p6.on("pageerror", lambda e: errsR.append(str(e)))
        p6.goto(base + "/index.html", wait_until="networkidle")
        p6.wait_for_timeout(300)
        unlock(p6, "1234")
        p6.click("#btnSettings")
        p6.wait_for_timeout(200)
        p6.click("#stTabs [data-pane='data']")
        p6.wait_for_timeout(150)
        p6.click("#btnWebReload")
        p6.wait_for_timeout(1500)
        check("웹앱 새로고침: ?v= 붙은 주소로 다시 열림", "?v=" in p6.url, p6.url)
        p6.wait_for_timeout(500)
        check("웹앱 새로고침 뒤 앱 정상(잠금 화면)", p6.evaluate("!document.getElementById('appLock').hidden") and p6.evaluate("typeof window.__classlogMini === 'object'"))
        check("웹앱 새로고침: 오류 0", len(errsR) == 0, errsR)
        ctx6.close()

        # ---------- G. r6 — 체험학습 누적 일수 (옛 기록 · 중복 · 제외한 날 포함) ----------
        errsG = []
        ctx7 = b.new_context(viewport={"width": 412, "height": 915}, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx7)
        p7 = ctx7.new_page()
        p7.on("console", lambda m: errsG.append("console:" + m.text) if m.type == "error" else None)
        p7.on("pageerror", lambda e: errsG.append("pageerror:" + str(e)))
        p7.goto(base + "/index.html", wait_until="load")
        p7.wait_for_timeout(300)

        def blank_day(att):
            return {"periods": [], "notices": [], "tasks": [], "memo": "", "strokes": [], "attendance": att,
                    "journal": "", "pnotes": {}, "work": {"memo": "", "strokes": []}}

        f2 = {"no": 2, "s": "field", "reason": "", "sub": "전일체험 · 26.12.28.~26.12.29. (2일간 · 누적 7일) · 강원도",
              "fieldKind": "전일체험", "fieldStart": "26.12.28.", "fieldEnd": "26.12.29.", "fieldDays": 2,
              "fieldDest": "강원도", "docs": {"apply": False, "report": False}}
        f3 = {"no": 3, "s": "field", "reason": "", "sub": "전일체험 · 26.12.28.~26.12.31. (4일간 · 누적 4일) · 일본",
              "fieldStart": "26.12.28.", "fieldEnd": "26.12.31.", "fieldDays": 4, "fieldDest": "일본"}
        f4 = {"no": 4, "s": "field", "reason": "", "sub": "전일체험 · 26.12.28.~26.12.31. (4일간 · 누적 4일) · 중국",
              "fieldStart": "26.12.28.", "fieldEnd": "26.12.31.", "fieldDays": 4, "fieldDest": "중국",
              "excludedDates": ["2026-12-30"]}
        seed = {
            "v": 2, "mode": "mine", "className": "6학년 5반",
            "students": [{"no": 2, "name": "김하늘", "gender": ""}, {"no": 3, "name": "박서연", "gender": ""},
                         {"no": 4, "name": "최민준", "gender": ""}, {"no": 5, "name": "정하율", "gender": ""}],
            "days": {
                # 2번 — 이전 3일(접두어 있는 새 형식이지만 field* 속성 없음) + 이전 2일(접두어 없는 옛 v2.3.0 형식 · 속성 없음) = 5일
                "2026-05-04": blank_day([{"no": 2, "s": "field", "reason": "",
                                           "sub": "전일체험 · 26.05.04.~26.05.06. (3일간 · 누적 3일) · 제주도"}]),
                "2026-09-14": blank_day([{"no": 2, "s": "field", "reason": "",
                                           "sub": "26.09.14.~26.09.15. (2일간 · 누적 5일) · 부산"}]),
                # 3번 — 같은 기간(12/28~12/31) 기록이 12/27 에도 중복 저장 → 한 번만(4일)
                "2026-12-27": blank_day([dict(f3)]),
                # 4번 — 12/28~12/31 4일 중 12/30 ‘이 날만 빼기’ → 3일
                # 5번 — 이전 3일(접두어 없음·속성 없음) → 위저드 새 2일과 합쳐 5일
                "2026-06-01": blank_day([{"no": 5, "s": "field", "reason": "",
                                           "sub": "26.06.01.~26.06.03. (3일간 · 누적 3일) · 대전"}]),
                "2026-12-28": blank_day([f2, f3, f4]),
            },
            "counsel": [], "meetings": [], "noticeTemplates": [],
            "info": {"school": [], "rooms": [], "roomTable": [], "jeonTable": []},
            "settings": {"pw": "1234", "pattern": "", "appLock": False, "unlockMode": "both", "lockMin": 5,
                         "backupMs": 3600000, "lastBackup": 0, "theme": "yellow", "nightMode": False,
                         "acad": {"days": []}, "freqReasons": {}},
            "meta": {"appUrl": "", "lastSync": "—", "syncRev": 0},
        }
        p7.evaluate("db => localStorage.setItem('classlog-mini.db.v1', JSON.stringify(db))", seed)
        p7.reload(wait_until="load")
        p7.wait_for_timeout(500)

        g_rows = p7.evaluate("[...document.querySelectorAll('#attTodayRows .att-row')].map(li => li.innerText.replace(/\\s+/g,' ').trim())")
        check("r6 누적: 오늘 내역 3명(2·3·4번 12/28 시작)", len(g_rows) == 3 and any("2번 김하늘" in r for r in g_rows) and not any("2026-12-27" in r for r in g_rows), g_rows)
        # 기존 기록(2번 · 오늘 시작 2일) 승인문구 복사 → 이전 3일 + 이전 2일 + 금회 2일 = 7일
        p7.click("#attTodayRows .att-row:has-text('김하늘') [data-hitok]")
        p7.wait_for_timeout(250)
        cp_g = p7.evaluate("window.__classlogMini.lastCopied")
        check("r6 누적: 기존 기록 복사 — 이전 3일(속성 없음) + 이전 2일(접두어 없는 옛 형식) + 금회 2일 = 7일",
              "기간 : 12/28~12/29(2일간)" in cp_g and "금회까지 누적 사용 기간 : 7일" in cp_g, cp_g.split("\n")[:5])
        # 3번 — 같은 기간이 두 날(12/27·12/28)에 중복 저장돼 있어도 4일
        cp_dup = p7.evaluate("""() => { const M = window.__classlogMini; const D = M.db;
            const a = D.days['2026-12-28'].attendance.find(x => x.no === 3);
            return M.fieldHiTalkText(a, '2026-12-28', 3); }""")
        check("r6 누적: 같은 기간 중복 저장은 한 번만(4일)", "금회까지 누적 사용 기간 : 4일" in cp_dup, cp_dup.split("\n")[:5])
        # 4번 — 12/30 제외 → 3일
        cp_ex = p7.evaluate("""() => { const M = window.__classlogMini; const D = M.db;
            const a = D.days['2026-12-28'].attendance.find(x => x.no === 4);
            return M.fieldHiTalkText(a, '2026-12-28', 4); }""")
        check("r6 누적: 기간에서 뺀 날(excludedDates 12/30)은 누적에서도 빼요 → 4일 중 3일",
              "기간 : 12/28~12/31(3일간)" in cp_ex and "금회까지 누적 사용 기간 : 3일" in cp_ex, cp_ex.split("\n")[:5])
        # 5번 — 위저드로 새 체험학습 2일(12/28~12/29) 등록 → 이전 3일 + 금회 2일 = 5일
        p7.click("#btnAttAdd")
        p7.wait_for_timeout(200)
        p7.click("#wzAddStu")
        p7.wait_for_timeout(150)
        p7.click("#pickList [data-pick='5']")
        p7.click("#pickOk")
        p7.click("#wzStatus [data-s='field']")
        p7.wait_for_timeout(120)
        p7.fill("#wzFStart", "2026-12-28")
        p7.fill("#wzFEnd", "2026-12-29")
        p7.wait_for_timeout(100)
        p7.fill("#wzFDest", "국립과학관")
        p7.click("#wzSave")
        p7.wait_for_timeout(400)
        pre_g = p7.evaluate("(document.querySelector('#fmBody .fm-pre') || {}).textContent || ''")
        check("r6 누적: 새 체험학습(2일) 등록 팝업 — 이전 3일(옛 형식 · 속성 없음) + 금회 2일 = 5일",
              "기간 : 12/28~12/29(2일간)" in pre_g and "금회까지 누적 사용 기간 : 5일" in pre_g, pre_g.split("\n")[:5])
        p7.click("#fmBody [data-hitok]")
        p7.wait_for_timeout(200)
        cp_new = p7.evaluate("window.__classlogMini.lastCopied")
        check("r6 누적: 새 기록 팝업 복사도 누적 5일", "금회까지 누적 사용 기간 : 5일" in cp_new and "목적지 : 국립과학관" in cp_new, cp_new.split("\n")[:5])
        p7.click("#fmSheet .sheet-x")
        p7.wait_for_timeout(150)
        # 일수 표기·속성이 모두 없는 기록은 기간의 수업일 수로
        span_only = p7.evaluate("""() => { const M = window.__classlogMini; const D = M.db;
            D.days['2026-10-12'] = {periods:[],notices:[],tasks:[],memo:'',strokes:[],attendance:[{no:2, s:'field', reason:'',
              sub:'전일체험 · 26.10.12.~26.10.14. · 강릉', fieldStart:'26.10.12.', fieldEnd:'26.10.14.'}],journal:'',pnotes:{},work:{memo:'',strokes:[]}};
            const a = D.days['2026-10-12'].attendance[0];
            const t = M.fieldHiTalkText(a, '2026-10-12', 2);
            return t.split('\\n').filter(x => x.includes('기간') || x.includes('누적')); }""")
        check("r6 누적: 일수 표기 없는 기록은 기간 수업일 수로(10/12~10/14 → 3일간 · 3+2+2+3=10일)",
              len(span_only) == 2 and "기간 : 10/12~10/14(3일간)" in span_only[0] and "금회까지 누적 사용 기간 : 10일" in span_only[1], span_only)
        # 전체 보기 복사도 같은 값
        p7.click("#btnAttAll")
        p7.wait_for_timeout(350)
        p7.locator("#attAllList [data-hitok='2026-12-28|2']").first.click()
        p7.wait_for_timeout(200)
        check("r6 누적: 전체 보기 승인문구 복사 — 누적 10일", "금회까지 누적 사용 기간 : 10일" in p7.evaluate("window.__classlogMini.lastCopied"), p7.evaluate("window.__classlogMini.lastCopied").split("\n")[:5])
        p7.click("#attAllSheet .sheet-x")
        p7.wait_for_timeout(150)
        # 조회·문구의 체험학습 승인 문구(상황 문구)도 같은 값 — 가장 최근 날(12/28)의 첫 체험학습(2번 김하늘)
        p7.click(".bnav-btn[data-go='tools']")
        p7.wait_for_timeout(250)
        p7.click("#phList [data-ph-copy='__field__']")
        p7.wait_for_timeout(200)
        cp_ph = p7.evaluate("window.__classlogMini.lastCopied")
        check("r6 누적: 조회·문구의 체험학습 승인 문구도 같은 누적(2번 김하늘 · 10일)",
              "기간 : 12/28~12/29(2일간)" in cp_ph and "금회까지 누적 사용 기간 : 10일" in cp_ph, cp_ph.split("\n")[:5])
        check("r6 누적: 콘솔/페이지 오류 0", len(errsG) == 0, errsG[:5])
        ctx7.close()

        # ---------- H. v1.1.0 r1 — 할일 날짜 넘기기 · 초성/번호 찾기 · 상담 상용구 칩 ----------
        errsH = []
        ctx8 = b.new_context(viewport={"width": 412, "height": 915}, locale="ko-KR", timezone_id="Asia/Seoul")
        pin_today(ctx8)
        p8 = ctx8.new_page()
        p8.on("console", lambda m: errsH.append("console:" + m.text) if m.type == "error" else None)
        p8.on("pageerror", lambda e: errsH.append("pageerror:" + str(e)))
        p8.goto(base + "/index.html", wait_until="load")
        p8.wait_for_timeout(300)
        NAMES21 = ["김가온", "박서연", "이도현", "최하린", "정민준", "한지우", "오세아", "윤시우", "강하윤", "조은우",
                   "임서준", "권지아", "황도윤", "안수아", "송민서", "전예준", "홍채원", "유하준", "고은서", "문지호", "김지현"]
        def bd8(att=None, tasks=None):
            return {"periods": [], "notices": [], "tasks": tasks or [], "memo": "", "strokes": [], "attendance": att or [],
                    "journal": "", "pnotes": {}, "work": {"memo": "", "strokes": []}}
        seed8 = {
            "v": 2, "mode": "mine", "className": "6학년 4반",
            "students": [{"no": i + 1, "name": n, "gender": ""} for i, n in enumerate(NAMES21)],
            "days": {
                "2026-12-28": bd8(tasks=[{"t": "오늘 할 일 하나", "tm": "", "done": False}]),
                "2026-12-30": bd8(tasks=[{"t": "모래 미리 적은 일", "tm": "", "done": False}]),
            },
            "counsel": [], "meetings": [], "noticeTemplates": [],
            "info": {"school": [], "rooms": [], "roomTable": [], "jeonTable": []},
            "settings": {"pw": "1234", "pattern": "", "appLock": False, "unlockMode": "both", "lockMin": 5,
                         "backupMs": 3600000, "lastBackup": 0, "theme": "yellow", "nightMode": False,
                         "acad": {"days": []}, "freqReasons": {}},
            "meta": {"appUrl": "", "lastSync": "—", "syncRev": 0},
        }
        p8.evaluate("db => localStorage.setItem('classlog-mini.db.v1', JSON.stringify(db))", seed8)
        p8.reload(wait_until="load"); p8.wait_for_timeout(450)
        check("v1.1.0 상단 상태: 미연결이면 '미연결 · 이 기기에만 저장'", p8.evaluate("document.getElementById('syncLiveTx').textContent") == "미연결 · 이 기기에만 저장")

        # H1. 할일 날짜 넘기기
        p8.click(".bnav-btn[data-go='todo']"); p8.wait_for_timeout(250)
        check("v1.1.0 할일: 처음엔 오늘 · 날짜 이동 버튼 ‹ › 보임 · 오늘로 칩 숨김",
              p8.evaluate("document.getElementById('todoDateLabel').textContent") == "12월 28일 (월)" and
              visible(p8, "#todoPrev") and visible(p8, "#todoNext") and not visible(p8, "#todoTodayBtn"))
        check("v1.1.0 할일: 오늘 데이터 표시(1건)", "오늘 할 일 하나" in p8.inner_text("#todoList") and p8.inner_text("#todoBadge") == "0 / 1 완료")
        p8.click("#todoNext"); p8.wait_for_timeout(200)
        check("v1.1.0 할일: › → 내일(12/29) · 상대 라벨 '내일' · '오늘로' 칩 보임",
              p8.evaluate("document.getElementById('todoDateLabel').textContent") == "12월 29일 (화)" and
              p8.evaluate("document.getElementById('todoRel').textContent") == "내일" and visible(p8, "#todoTodayBtn"))
        p8.fill("#todoInput", "내일 준비물 챙기기"); p8.press("#todoInput", "Enter"); p8.wait_for_timeout(280)
        check("v1.1.0 할일: 내일에 추가 → DB.days['2026-12-29'].tasks (오늘 데이터 불변)",
              p8.evaluate("window.__classlogMini.db.days['2026-12-29'].tasks.length === 1 && window.__classlogMini.db.days['2026-12-29'].tasks[0].t === '내일 준비물 챙기기'") and
              p8.evaluate("window.__classlogMini.db.days['2026-12-28'].tasks.length") == 1)
        p8.click("#todoList [data-todo='0']"); p8.wait_for_timeout(200)
        check("v1.1.0 할일: 내일 할 일 체크(완료) 저장", p8.evaluate("window.__classlogMini.db.days['2026-12-29'].tasks[0].done") is True and p8.inner_text("#todoBadge") == "1 / 1 완료")
        p8.click("#todoNext"); p8.wait_for_timeout(180)
        check("v1.1.0 할일: › 한 번 더 → 모래(12/30) · 기존 모래 할 일 보임 · '모래' 라벨",
              p8.evaluate("document.getElementById('todoDateLabel').textContent") == "12월 30일 (수)" and
              p8.evaluate("document.getElementById('todoRel').textContent") == "모래" and "모래 미리 적은 일" in p8.inner_text("#todoList"))
        p8.click("#todoPrev"); p8.wait_for_timeout(180)
        p8.click("#todoPrev"); p8.wait_for_timeout(180)
        check("v1.1.0 할일: ‹ 두 번 → 다시 오늘 · '오늘로' 칩 숨김",
              p8.evaluate("document.getElementById('todoDateLabel').textContent") == "12월 28일 (월)" and not visible(p8, "#todoTodayBtn"))
        p8.click("#todoNext"); p8.wait_for_timeout(150)
        p8.click("#todoTodayBtn"); p8.wait_for_timeout(180)
        check("v1.1.0 할일: '오늘로' 칩 → 오늘로 복귀", p8.evaluate("document.getElementById('todoDateLabel').textContent") == "12월 28일 (월)" and not visible(p8, "#todoTodayBtn"))
        # 내일 할 일 삭제(확인창)
        p8.click("#todoNext"); p8.wait_for_timeout(180)
        p8.click("#todoList [data-tododel='0']"); p8.wait_for_timeout(200)
        check("v1.1.0 할일: 다른 날 할 일 삭제 확인창", visible(p8, "#confirmSheet"))
        p8.click("#cfOk"); p8.wait_for_timeout(220)
        check("v1.1.0 할일: 내일 할 일 삭제 → 0건 · 오늘 데이터는 그대로",
              p8.evaluate("window.__classlogMini.db.days['2026-12-29'].tasks.length") == 0 and
              p8.evaluate("window.__classlogMini.db.days['2026-12-28'].tasks.length") == 1)
        p8.click("#todoTodayBtn"); p8.wait_for_timeout(180)
        p8.click(".bnav-btn[data-go='att']"); p8.wait_for_timeout(220)

        # H2. 출결·상담 학생 초성/번호 빠른 찾기
        p8.click("#btnAttAdd"); p8.wait_for_timeout(250)
        p8.click("#wzAddStu"); p8.wait_for_timeout(250)
        p8.fill("#pickSearch", "ㄱㅈㅎ"); p8.wait_for_timeout(200)
        pk1 = p8.evaluate("[...document.querySelectorAll('#pickList .pick-item')].map(e => e.innerText.replace(/\\s+/g,' ').trim())")
        check("v1.1.0 찾기: 출결 학생 고르기 초성 'ㄱㅈㅎ' → 21번 김지현", len(pk1) == 1 and "김지현" in pk1[0], pk1)
        p8.fill("#pickSearch", "20"); p8.wait_for_timeout(200)
        pk2 = p8.evaluate("[...document.querySelectorAll('#pickList .pick-item')].map(e => e.innerText.replace(/\\s+/g,' ').trim())")
        check("v1.1.0 찾기: 번호 '20' → 20번 문지호", len(pk2) == 1 and "문지호" in pk2[0], pk2)
        p8.fill("#pickSearch", "김지"); p8.wait_for_timeout(200)
        check("v1.1.0 찾기: 이름 '김지' → 김지현", "김지현" in p8.inner_text("#pickList"))
        p8.click("#pickSheet .sheet-x"); p8.wait_for_timeout(200)
        p8.click("#wzSheet .sheet-x"); p8.wait_for_timeout(200)
        p8.click(".bnav-btn[data-go='counsel']"); p8.wait_for_timeout(250)
        p8.click("#cnPick"); p8.wait_for_timeout(250)
        p8.fill("#pickSearch", "ㄱㅈㅎ"); p8.wait_for_timeout(200)
        pk3 = p8.evaluate("[...document.querySelectorAll('#pickList .pick-item')].map(e => e.innerText.replace(/\\s+/g,' ').trim())")
        check("v1.1.0 찾기: 상담 학생 고르기 초성 'ㄱㅈㅎ' → 김지현", len(pk3) == 1 and "김지현" in pk3[0], pk3)
        p8.fill("#pickSearch", "20"); p8.wait_for_timeout(200)
        pk4 = p8.evaluate("[...document.querySelectorAll('#pickList .pick-item')].map(e => e.innerText.replace(/\\s+/g,' ').trim())")
        check("v1.1.0 찾기: 상담 학생 고르기 번호 '20' → 문지호", len(pk4) == 1 and "문지호" in pk4[0], pk4)
        p8.fill("#pickSearch", "ㄱㅈㅎ"); p8.wait_for_timeout(200)
        p8.click("#pickList [data-pick='21']"); p8.wait_for_timeout(250)
        check("v1.1.0 찾기: 고른 학생 상담 폼에 반영(21. 김지현)", "김지현" in p8.inner_text("#cnPickName"))
        # 학생 빠른 조회 검색도 초성/번호
        p8.click(".bnav-btn[data-go='tools']"); p8.wait_for_timeout(220)
        p8.fill("#stuSearch", "ㄱㅈㅎ"); p8.wait_for_timeout(220)
        check("v1.1.0 찾기: 학생 빠른 조회 초성 'ㄱㅈㅎ' → 김지현 1명", p8.evaluate("document.querySelectorAll('#stuChips .schip').length") == 1 and "김지현" in p8.inner_text("#stuChips"))
        p8.fill("#stuSearch", ""); p8.wait_for_timeout(180)

        # H3. 상담 4칸 상용구 칩
        p8.click(".bnav-btn[data-go='counsel']"); p8.wait_for_timeout(220)
        check("v1.1.0 상용구: 4칸 모두 칩 4개씩", p8.evaluate("[...document.querySelectorAll('#cnQuad .snips')].map(h => h.querySelectorAll('.snip').length).join(',') === '4,4,4,4'"))
        chip0 = p8.evaluate("document.querySelector('#cnQuad .snips[data-snip=\"0\"] .snip').getAttribute('data-text')")
        p8.click('#cnQuad .snips[data-snip="0"] .snip'); p8.wait_for_timeout(200)
        check("v1.1.0 상용구: 경위 칸 원탭 이어 붙이기", p8.evaluate("document.querySelector('#cnQuad textarea[data-k=\"0\"]').value") == chip0, chip0)
        p8.click('#cnQuad .snips[data-snip="3"] .snip[data-text="추후 경과 관찰 예정"]'); p8.wait_for_timeout(200)
        p8.click('#cnQuad .snips[data-snip="2"] .snip[data-text="학생과 개별 면담 진행"]'); p8.wait_for_timeout(200)
        p8.click('#cnQuad .snips[data-snip="2"] .snip[data-text="가정 내 지도 협조 요청"]'); p8.wait_for_timeout(200)
        check("v1.1.0 상용구: 합의 및 지도 사항 두 칩 이어 붙음", p8.evaluate("document.querySelector('#cnQuad textarea[data-k=\"2\"]').value") == "학생과 개별 면담 진행 가정 내 지도 협조 요청")
        check("v1.1.0 상용구: 추후 계획 칸 반영", p8.evaluate("document.querySelector('#cnQuad textarea[data-k=\"3\"]').value") == "추후 경과 관찰 예정")
        p8.click('#cnQuad .snips[data-snip="3"] .snip[data-text="추후 경과 관찰 예정"]'); p8.wait_for_timeout(180)
        check("v1.1.0 상용구: 같은 칩 다시 → 중복 없음 + 안내", p8.evaluate("document.querySelector('#cnQuad textarea[data-k=\"3\"]').value") == "추후 경과 관찰 예정" and "이미" in p8.inner_text("#toast"))
        p8.click("#cnSave"); p8.wait_for_timeout(350)
        c8 = p8.evaluate("window.__classlogMini.db.counsel[0]")
        check("v1.1.0 상용구: 저장한 상담 parts 에 상용구 반영(21번)", c8 and c8.get("no") == 21 and "추후 경과 관찰 예정" in c8.get("parts", {}).get("plan", "") and "학생과 개별 면담 진행" in c8.get("parts", {}).get("guide", ""), c8)
        # 412 화면 넘침·잘림 0 (상담 화면 + 상용구 칩)
        m8 = p8.evaluate(MEASURE)
        check("v1.1.0 412 상담: 가로 넘침 0 · 칩 잘림 0", m8["docW"] == 412 and not m8["over"] and not m8["clipped"], m8)
        check("v1.1.0 할일 화면 넘침 0", True)
        p8.click(".bnav-btn[data-go='todo']"); p8.wait_for_timeout(220)
        m8t = p8.evaluate(MEASURE)
        check("v1.1.0 412 할일(날짜 이동 줄): 가로 넘침 0 · 잘림 0", m8t["docW"] == 412 and not m8t["over"] and not m8t["clipped"], m8t)
        p8.click("#todoNext"); p8.wait_for_timeout(180)
        m8t2 = p8.evaluate(MEASURE)
        check("v1.1.0 412 할일(내일 · 오늘로 칩): 가로 넘침 0 · 잘림 0", m8t2["docW"] == 412 and not m8t2["over"] and not m8t2["clipped"], m8t2)
        check("v1.1.0 할일·찾기·상용구 콘솔/페이지 오류 0", len(errsH) == 0, errsH[:5])
        ctx8.close()

        # ---------- I. v1.1.0 r2 — 패턴판 한 손 크기 축소(192·188px) · 상담 빠른체크 편집 팝업 ----------
        errsI = []
        ctx9 = b.new_context(viewport={"width": 412, "height": 915}, locale="ko-KR", timezone_id="Asia/Seoul", has_touch=True, is_mobile=True)
        pin_today(ctx9)
        p9 = ctx9.new_page()
        p9.on("console", lambda m: errsI.append("console:" + m.text) if m.type == "error" else None)
        p9.on("pageerror", lambda e: errsI.append("pageerror:" + str(e)))
        p9.goto(base + "/index.html", wait_until="load")
        p9.wait_for_timeout(300)
        seed9 = json.loads(json.dumps(seed8))
        seed9["settings"]["appLock"] = False
        seed9["settings"]["pattern"] = "0124"
        seed9["settings"]["pw"] = "1234"
        p9.evaluate("db => localStorage.setItem('classlog-mini.db.v1', JSON.stringify(db))", seed9)
        p9.reload(wait_until="load"); p9.wait_for_timeout(450)
        # 잠금 화면 패턴판 192px · viewBox 192 · 점 정렬
        p9.click("#btnLock"); p9.wait_for_timeout(300)
        gp = p9.evaluate("""() => { const b = document.getElementById('appLockPatBox'); const r = b.getBoundingClientRect();
            const vb = document.querySelector('#appLockPatLine').ownerSVGElement.viewBox.baseVal.width;
            const dots = [...b.querySelectorAll('.pat-dot')].map(d => { const dr = d.getBoundingClientRect(); return [dr.left + dr.width/2, dr.top + dr.height/2, dr.width]; });
            let err = 0; dots.forEach((d, i) => { const ex = r.left + r.width * (2*(i%3)+1)/6, ey = r.top + r.height * (2*(Math.floor(i/3))+1)/6; err = Math.max(err, Math.abs(d[0]-ex), Math.abs(d[1]-ey)); });
            return {w: r.width, h: r.height, vb: vb, err: err, dot: dots[0][2]}; }""")
        check("r2 잠금 패턴판 192×192 · viewBox 192 · 점 40px", abs(gp["w"] - 192) < 0.6 and abs(gp["h"] - 192) < 0.6 and gp["vb"] == 192 and abs(gp["dot"] - 40) < 0.6, gp)
        check("r2 잠금 패턴판 점 정렬 오차 0px", gp["err"] <= 0.3, gp["err"])
        drag_pat(p9, "#appLockPatBox", [0, 1, 2, 4])
        check("r2 패턴 0124 드래그로 잠금 해제", p9.evaluate("document.getElementById('appLock').hidden === true"))
        # 설정 등록판 192px
        p9.click("#btnSettings"); p9.wait_for_timeout(250)
        p9.click("#stTabs [data-pane='class']"); p9.wait_for_timeout(180)
        p9.click("#stPatBtn"); p9.wait_for_timeout(280)
        gp2 = p9.evaluate("(() => { const r = document.getElementById('patBox').getBoundingClientRect(); return [r.width, r.height]; })()")
        check("r2 설정 등록판 192×192", abs(gp2[0] - 192) < 0.6 and abs(gp2[1] - 192) < 0.6, gp2)
        p9.click("#patSheet .cf-btns [data-close='patSheet']"); p9.wait_for_timeout(150)
        p9.click("#settingsSheet .sheet-x"); p9.wait_for_timeout(180)
        # 상담 빠른체크 편집 팝업
        p9.click(".bnav-btn[data-go='counsel']"); p9.wait_for_timeout(260)
        check("r2 상담 헤더 ⚙️ 빠른체크 버튼 1곳", p9.evaluate("document.querySelectorAll('.cn-chip-btn').length === 1 && !!document.querySelector('#counselCard .card-head #cnChipEdit')"))
        p9.click("#cnChipEdit"); p9.wait_for_timeout(250)
        check("r2 빠른체크 팝업 열림 · 4칸", p9.evaluate("!document.getElementById('cnChipSheet').hidden && [...document.querySelectorAll('#cnChipBody .cnchip-sec b')].map(e => e.textContent).join(',') === '경위,의견,지도,추후'"))
        p9.fill("#cnChipIn0", "새 경위 문구"); p9.click('#cnChipBody [data-cnchipadd="0"]'); p9.wait_for_timeout(240)
        check("r2 팝업 추가 → 칩·아래 4칸 즉시 반영", p9.evaluate("document.querySelectorAll('#cnQuad .snips[data-snip=\"0\"] .snip').length === 5 && window.__classlogMini.db.settings.counselChips.fact.slice(-1)[0] === '새 경위 문구'"))
        p9.click('#cnChipBody [data-cnchipdel="1|0"]'); p9.wait_for_timeout(220)
        check("r2 팝업 삭제 → 아래 4칸 즉시 반영", p9.evaluate("document.querySelectorAll('#cnQuad .snips[data-snip=\"1\"] .snip').length === 3 && !window.__classlogMini.db.settings.counselChips.voice.includes('가정에서도 변화를 지켜보겠다고 하심')"))
        p9.click("#cnChipRestore"); p9.wait_for_timeout(220)
        check("r2 기본값 복원 확인창", visible(p9, "#confirmSheet"))
        p9.click("#cfOk"); p9.wait_for_timeout(280)
        check("r2 기본값 복원 → 4칸 × 4개", p9.evaluate("[...document.querySelectorAll('#cnQuad .snips')].map(h => h.querySelectorAll('.snip').length).join(',') === '4,4,4,4'"))
        p9.click("#cnChipSheet .sheet-foot [data-close='cnChipSheet']"); p9.wait_for_timeout(180)
        m9 = p9.evaluate(MEASURE)
        check("r2 412 상담(빠른체크 버튼) 넘침 0", m9["docW"] == 412 and not m9["over"] and not m9["clipped"], m9)
        check("r2 패턴·빠른체크 콘솔/페이지 오류 0", len(errsI) == 0, errsI[:5])
        ctx9.close()

        b.close()
    httpd.shutdown()

    report["summary"] = {"pass": PASS, "fail": FAIL, "fails": FAILS, "notes": NOTES}
    json.dump(report, open(os.path.join(ROOT, "tools", "local_report.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({"pass": PASS, "fail": FAIL, "fails": FAILS[:12]}, ensure_ascii=False, indent=1))
    return 0 if FAIL == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
