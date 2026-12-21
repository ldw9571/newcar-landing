/* 신차렌트 홈페이지 — 고객 화면 동작 */
(function () {
  'use strict';
  var cfg = window.SITE_CONFIG || {};
  var live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  var LEAD_URL = '/api/lead';
  var THEMES = ['blue', 'ice', 'charcoal', 'mono', 'midnight', 'red', 'skw', 'skg'];
  var LEGACY = { dark: 'midnight', bright: 'blue' };
  var pageLoadedAt = Date.now();
  var allCars = [];
  var state = { cat: '전체', q: '', sort: 'rec', page: 1 };
  var PAGE = document.body.getAttribute('data-page') || 'home';

  var SAMPLE_CARS = [
    { id: 'demo-1', brand: 'KIA', name: '쏘렌토 하이브리드', trim: '1.6T 노블레스', category: '국산', monthly_price: 450000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '즉시출고', body_type: 'suv', featured: true, instant: true, stock: 3, price_table: [{ term: '48개월', deposit: '선수금 0%', mileage: '연 2만km', monthly: 560000 }, { term: '48개월', deposit: '선수금 10%', mileage: '연 2만km', monthly: 510000 }, { term: '60개월', deposit: '선수금 0%', mileage: '연 2만km', monthly: 490000 }, { term: '60개월', deposit: '선수금 10%', mileage: '연 2만km', monthly: 450000 }, { term: '60개월', deposit: '선수금 10%', mileage: '연 3만km', monthly: 472000 }] },
    { id: 'demo-2', brand: 'TESLA', name: '모델Y', trim: 'RWD · 전기 · 5인승', category: '전기', monthly_price: 500000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '전기차', body_type: 'suv', featured: true },
    { id: 'demo-3', brand: 'BMW', name: '520i M 스포츠', trim: '가솔린 · 2.0', category: '수입', monthly_price: 790000, term_text: '48개월', deposit_text: '선수금 20%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan', featured: true },
    { id: 'demo-4', brand: 'HYUNDAI', name: '그랜저', trim: '2.5 가솔린 캘리그래피', category: '국산', monthly_price: 590000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan', instant: true, stock: 1 },
    { id: 'demo-5', brand: 'HYUNDAI', name: '아이오닉5', trim: '롱레인지 익스클루시브', category: '전기', monthly_price: 420000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '전기차', body_type: 'suv' },
    { id: 'demo-6', brand: 'HYUNDAI', name: '아반떼', trim: '1.6 가솔린 모던', category: '국산', monthly_price: 290000, term_text: '60개월', deposit_text: '보증금 0원', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan' }
  ];

  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function cond(c) { return [c.deposit_text, c.term_text, c.mileage_text].filter(Boolean).join(' · '); }
  function fullName(c) { return (c.brand ? c.brand + ' ' : '') + c.name; }

  /* 사진이 없을 때 쓰는 차량 그림 */
  function carSvg(type) {
    var suv = '<path class="body" d="M78 232 L72 150 C72 120 84 98 110 94 L540 90 C566 90 584 98 600 112 L664 152 L748 164 C774 168 790 184 790 204 L790 226 C790 234 784 238 774 238 L90 238 C82 238 78 236 78 232 Z"/>' +
      '<path class="glass" d="M110 104 L250 104 L250 150 L96 150 C96 126 100 110 110 104 Z M264 104 L420 104 L420 150 L264 150 Z M434 104 L540 102 C556 102 568 108 580 118 L626 150 L434 150 Z"/>' +
      '<path class="lamp" d="M736 166 L786 178 L784 190 L740 184 Z"/><path fill="#B3261E" d="M74 152 L88 152 L90 180 L76 180 Z"/>';
    var sedan = '<path class="body" d="M72 226 C66 208 76 194 100 190 L252 170 C304 128 356 106 432 102 L540 102 C602 104 650 128 692 160 L748 172 C772 177 786 192 786 210 L786 224 C786 232 780 236 770 236 L84 236 C78 236 74 232 72 226 Z"/>' +
      '<path class="glass" d="M318 164 C350 134 384 120 436 118 L490 118 L490 166 Z M504 118 L540 118 C590 120 624 138 656 164 L504 166 Z"/>' +
      '<path class="lamp" d="M740 176 L780 186 L778 198 L744 194 Z"/><path fill="#B3261E" d="M74 200 L108 194 L108 204 L76 210 Z"/>';
    var wx = type === 'sedan' ? [222, 640] : [206, 640];
    var wheels = wx.map(function (x) {
      return '<circle cx="' + x + '" cy="236" r="46" fill="#17181C"/><circle class="rim" cx="' + x + '" cy="236" r="28"/><circle cx="' + x + '" cy="236" r="8" fill="#2A2D33"/>';
    }).join('');
    return '<svg class="car-svg" viewBox="0 60 860 220" aria-hidden="true" focusable="false"><ellipse class="floor" cx="430" cy="266" rx="390" ry="12"/>' + (type === 'sedan' ? sedan : suv) + wheels + '</svg>';
  }
  function carVisual(c) {
    if (c.image_url) return '<img src="' + esc(c.image_url) + '" alt="' + esc(fullName(c)) + '" loading="lazy">';
    return carSvg(c.body_type);
  }

  function sb(path) {
    return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + path, { headers: { apikey: cfg.supabaseAnonKey } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }

  /* ---------- 방문 수·유입 경로 (분석용, 개인 정보 없이 하루 합계만) ---------- */
  // 처음 들어온 경로를 30일 기억 → 신청할 때 같이 보냄 (네이버 광고 키워드 등)
  function sourceOf() {
    var p = new URLSearchParams(location.search), ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    if (ref === location.hostname) ref = '';
    var kw = p.get('n_keyword') || p.get('n_query') || p.get('utm_term') || p.get('keyword') || '';
    var src = '';
    if (p.get('n_media') || p.get('n_keyword') || p.get('n_ad') || /naver/i.test(p.get('utm_source') || '') && /cpc|ad|powerlink/i.test(p.get('utm_medium') || '')) src = 'naver_ad';
    else if (p.get('utm_source')) src = ({ naver: 'naver', google: 'google', daum: 'daum', kakao: 'kakao', instagram: 'instagram', youtube: 'youtube' })[p.get('utm_source').toLowerCase()] || 'other';
    else if (/naver\./.test(ref)) src = 'naver';
    else if (/google\./.test(ref)) src = 'google';
    else if (/daum\.|kakao\./.test(ref)) src = /kakao/.test(ref) ? 'kakao' : 'daum';
    else if (/instagram\./.test(ref)) src = 'instagram';
    else if (/youtube\.|youtu\.be/.test(ref)) src = 'youtube';
    else if (ref) src = 'other';
    return src ? { source: src, keyword: kw.slice(0, 40) } : null;
  }
  var visit = (function () {
    var now = Date.now(), first = null, sess = null, isNew = false;
    try {
      first = JSON.parse(localStorage.getItem('visit-first') || 'null');
      sess = JSON.parse(sessionStorage.getItem('visit-sess') || 'null');
      var found = sourceOf();
      if (!sess) sess = found || { source: 'direct', keyword: '' };
      else if (found) sess = found;                                // 같은 탭에서 광고를 다시 누르고 온 경우
      sessionStorage.setItem('visit-sess', JSON.stringify(sess));
      if (!first || now - first.at > 30 * 864e5) first = { source: sess.source, keyword: sess.keyword, landing: location.pathname, at: now };
      localStorage.setItem('visit-first', JSON.stringify(first));
      var last = Number(localStorage.getItem('visit-day') || 0), day = Math.floor((now + 9 * 36e5) / 864e5);
      isNew = last !== day; localStorage.setItem('visit-day', String(day));   // 하루 1번만 방문자로 셈
    } catch (e) { sess = sess || { source: 'direct', keyword: '' }; first = first || { source: sess.source, keyword: sess.keyword, landing: location.pathname }; }
    return { sess: sess, first: first, isNew: isNew };
  })();
  function trackVisit() {
    if (!live) return;
    if (/[?&]notrack=1/.test(location.search)) return;
    fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/track_visit', {
      method: 'POST', keepalive: true,
      headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: location.pathname, p_source: visit.sess.source, p_keyword: visit.sess.keyword || '', p_new: visit.isNew })
    }).catch(function () {});
  }

  function applyTheme(t) {
    t = LEGACY[t] || t;
    if (THEMES.indexOf(t) < 0) return;
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('site-theme', t); } catch (e) {}
  }

  function applySite(row) {
    if (!row) return;
    applyTheme(row.theme);
    if ('brand' in row) { // 관리자 > 사이트 정보
      cfg.brand = row.brand || cfg.brand; cfg.brandPartner = row.brand_partner; cfg.dealerBadge = row.dealer_badge; cfg.brandSub = row.dealer_badge || '';
      cfg.phone = row.phone || cfg.phone;
      cfg.company = { name: row.company_name, ceo: row.ceo, bizNo: row.biz_no, address: row.address, hours: row.hours };
      fillStatic();
    }
    if ('side_mode' in row) renderSide(row);
    if (row.tv_title) $$('[data-tv-title]').forEach(function (el) { el.textContent = row.tv_title; });
    if ('privacy_name' in row) fillPrivacy(row);
    if ('video_main_id' in row) {
      setupVideos({ list: row.video_main_list, live: row.video_main_id, liveTitle: row.video_main_title, shorts: row.video_shorts_id, shortsTitle: row.video_shorts_title });
    }
    if (row.show_stats && $('#stats')) {
      // 시작 숫자 + 실제 홈페이지 상담·출고 건수
      $('[data-stat="quotes"]').textContent = won((row.stat_quotes || 0) + (row.live_quotes || 0));
      $('[data-stat="month"]').textContent = won((row.stat_month || 0) + (row.live_month || 0));
      $('[data-stat="total"]').textContent = won((row.stat_total || 0) + (row.live_delivered || 0));
      $('#stats').hidden = false;
    }
  }

  /* 메인 오른쪽 카드: 관리자 > 사이트 디자인에서 문구·종류(대리점 배너 / 방송 영상) 변경 */
  var ICON_ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h12M12 6l6 6-6 6" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg>';
  function lines(t) { return String(t || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function renderSide(row) {
    var card = $('#sideCard'); if (!card) return;
    var video = row.side_mode === 'video';
    card.classList.toggle('side-dealer', !video);
    card.setAttribute('data-goto', video ? 'tv' : 'apply');
    var tag = $('[data-side="tag"]', card), pts = $('[data-side="points"]', card);
    tag.innerHTML = (video ? '● ' : '<i aria-hidden="true">✓</i>') + esc(row.side_tag || '');
    tag.hidden = !row.side_tag;
    $('[data-side="title"]', card).innerHTML = lines(row.side_title).map(esc).join(' <br>');
    $('[data-side="desc"]', card).textContent = row.side_desc || '';
    var pl = lines(row.side_points);
    pts.innerHTML = pl.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join(''); pts.hidden = !pl.length;
    $('[data-side="icon"]', card).innerHTML = video ? ICON_PLAY : ICON_ARROW;
    $('[data-side="btn"]', card).textContent = row.side_btn || (video ? '영상 보기' : '무료 견적 받기');
  }
  /* 개인정보처리방침: 상호·보호책임자를 사이트 정보에서 채움 */
  function fillPrivacy(row) {
    $$('[data-pv]').forEach(function (el) {
      var v = { company: row.company_name || row.brand, name: row.privacy_name || cfg.privacyName, phone: row.privacy_phone || row.phone, email: row.privacy_email || cfg.privacyEmail }[el.getAttribute('data-pv')];
      if (v) el.textContent = v;
    });
  }

  function fillStatic() {
    $$('[data-brand]').forEach(function (el) { if (cfg.brand) el.textContent = cfg.brand; });
    $$('[data-brand-sub]').forEach(function (el) { el.textContent = cfg.brandSub || ''; el.hidden = !cfg.brandSub; });
    $$('[data-brand-partner]').forEach(function (el) { if (el.tagName !== 'IMG') el.textContent = cfg.brandPartner || ''; el.hidden = !cfg.brandPartner; if (el.nextElementSibling) el.nextElementSibling.hidden = !cfg.brandPartner; });
    $$('[data-dealer]').forEach(function (el) { el.textContent = cfg.dealerBadge || ''; el.closest('.dealer').hidden = !cfg.dealerBadge; });
    $$('[data-operator]').forEach(function (el) { el.textContent = cfg.dealerBadge ? cfg.dealerBadge + ' ' + (cfg.brand || '') + '가 운영하는 사이트입니다.' : ''; });
    $$('[data-phone]').forEach(function (el) { if (cfg.phone) el.textContent = cfg.phone; });
    $$('[data-tel-link]').forEach(function (el) { el.setAttribute('href', 'tel:' + String(cfg.phone || '').replace(/[^0-9+]/g, '')); });
    var co = cfg.company || {};
    var l1 = $('[data-company-line1]'), l2 = $('[data-company-line2]');
    var part = function (label, v) { return v ? label + ' ' + v : ''; };
    var join = function (a) { return a.filter(Boolean).join(' · '); };
    if (l1) l1.textContent = join([part('상호', co.name), part('대표', co.ceo), part('사업자등록번호', co.bizNo)]);
    if (l2) l2.textContent = join([part('주소', co.address), part('대표번호', cfg.phone), co.hours || '']);
  }

  /* 메인 배너: 관리자가 "메인 배너"로 고른 차량(최대 5대)이 넘어감 */
  var bnTimer = null;
  function renderBanner(cars) {
    var track = $('#bnTrack'), nav = $('#bnNav'), root = $('#banner');
    if (!track) return;
    var list = cars.filter(function (x) { return x.featured; }).slice(0, 5);
    if (!list.length && cars[0]) list = [cars[0]];
    if (!list.length) {
      track.innerHTML = '<div class="bn-slide"><div class="bn-copy">' + (cfg.dealerBadge ? '<span class="dealer"><i aria-hidden="true">✓</i><span data-dealer>' + esc(cfg.dealerBadge) + '</span></span>' : '') + '<span class="chip"><i></i>신차 장기렌트</span><p class="nm">원하는 차,<br>월 얼마인지 알려드려요</p><a class="btn btn-pt" href="/apply.html">무료 견적 받기 →</a></div></div>';
      nav.innerHTML = ''; return;
    }
    track.innerHTML = list.map(function (c, i) {
      var tag = c.badge || (c.category === '전기' ? '전기차' : '이번 달 특판');
      return '<div class="bn-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' / ' + list.length + '"' + (i ? ' aria-hidden="true"' : '') + '>' +
        '<div class="bn-car">' + carVisual(c) + '</div>' +
        '<div class="bn-copy">' + (cfg.dealerBadge ? '<span class="dealer"><i aria-hidden="true">✓</i><span data-dealer>' + esc(cfg.dealerBadge) + '</span></span>' : '') + '<span class="chip"><i></i>' + esc(tag) + '</span>' +
        '<' + (i ? 'p' : 'h1') + ' class="nm">' + esc(fullName(c)) + '</' + (i ? 'p' : 'h1') + '>' +
        '<p class="copy">' + esc(c.trim || '특판 물량을 확보한 이번 달 차량') + '</p>' +
        '<p class="bn-price"><span class="m">월</span><span class="v">' + won(c.monthly_price) + '</span><span class="w">원~</span></p>' +
        '<p class="bn-cond">' + esc(cond(c)) + '</p>' +
        '<button class="btn btn-pt" type="button" data-open="' + esc(c.id) + '"' + (i ? ' tabindex="-1"' : '') + '>이 차로 견적 받기 →</button></div></div>';
    }).join('');
    track.style.transform = '';
    if (bnTimer) clearInterval(bnTimer);
    if (list.length < 2) { nav.innerHTML = ''; return; }
    nav.innerHTML = list.map(function (c, i) { return '<button class="bn-dot" type="button" data-bn-go="' + i + '" aria-label="' + esc(c.name) + ' 보기"' + (i ? '' : ' aria-current="true"') + '></button>'; }).join('') +
      '<span class="sp"></span><button class="bn-arrow" type="button" data-bn="prev" aria-label="이전 차량">‹</button><button class="bn-arrow" type="button" data-bn="next" aria-label="다음 차량">›</button>';
    var idx = 0, paused = false;
    function go(n) {
      idx = (n + list.length) % list.length;
      track.style.transform = 'translateX(' + (-idx * 100) + '%)';
      $$('.bn-slide', track).forEach(function (s, i) {
        if (i === idx) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
        var b = $('[data-open]', s); if (b) b.tabIndex = i === idx ? 0 : -1;
      });
      $$('.bn-dot', nav).forEach(function (d, i) { if (i === idx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    }
    nav.onclick = function (e) {
      var a = e.target.closest('[data-bn]'), d = e.target.closest('[data-bn-go]');
      if (a) go(idx + (a.getAttribute('data-bn') === 'next' ? 1 : -1));
      if (d) go(Number(d.getAttribute('data-bn-go')));
    };
    root.onmouseenter = function () { paused = true; };
    root.onmouseleave = function () { paused = false; };
    root.onfocusin = function () { paused = true; };
    root.onfocusout = function () { paused = false; };
    var x0 = null;
    root.ontouchstart = function (e) { x0 = e.touches[0].clientX; paused = true; };
    root.ontouchend = function (e) {
      if (x0 !== null) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)); }
      x0 = null; paused = false;
    };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) bnTimer = setInterval(function () { if (!paused && !document.hidden) go(idx + 1); }, 5000);
  }


  /* ---------- 공통: 목록 · 페이지 번호 ---------- */
  function qs(k) { return new URLSearchParams(location.search).get(k) || ''; }
  function setQs(obj) {
    var u = new URL(location.href);
    Object.keys(obj).forEach(function (k) { if (obj[k] === '' || obj[k] == null || (k === 'page' && obj[k] === 1)) u.searchParams.delete(k); else u.searchParams.set(k, obj[k]); });
    history.replaceState(null, '', u.pathname + u.search);
  }
  function renderPager(total, size, page, onGo) {
    var nav = $('#pager'); if (!nav) return;
    var pages = Math.ceil(total / size);
    if (pages < 2) { nav.innerHTML = ''; return; }
    var from = Math.max(1, Math.min(page - 2, pages - 4)), to = Math.min(pages, from + 4), h = '';
    h += '<button type="button" data-pg="' + (page - 1) + '"' + (page === 1 ? ' disabled' : '') + ' aria-label="이전 페이지">‹</button>';
    for (var i = from; i <= to; i++) h += '<button type="button" data-pg="' + i + '"' + (i === page ? ' aria-current="page"' : '') + '>' + i + '</button>';
    h += '<button type="button" data-pg="' + (page + 1) + '"' + (page === pages ? ' disabled' : '') + ' aria-label="다음 페이지">›</button>';
    nav.innerHTML = h;
    nav.onclick = function (e) {
      var b = e.target.closest('[data-pg]'); if (!b || b.disabled) return;
      onGo(Number(b.getAttribute('data-pg')));
      var top = document.querySelector('.list-sec'); if (top) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  /* ---------- 신차 카드 ---------- */
  function carCard(c) {
    var stock = c.instant && c.stock > 0 ? '<span class="stock">즉시출고 ' + Number(c.stock) + '대</span>' : (c.instant ? '<span class="stock">즉시출고</span>' : '');
    // 상세 페이지는 아직 개발 사이트에서만 (운영은 카드에서 바로 견적 요청)
    var href = cfg.isDev && !/^demo-/.test(c.id) ? '/car.html?id=' + encodeURIComponent(c.id) : '';
    var vis = href ? '<a class="in" href="' + href + '" aria-label="' + esc(fullName(c)) + ' 자세히 보기">' + carVisual(c) + '</a>' : '<div class="in">' + carVisual(c) + '</div>';
    return '<article class="card lift" data-card="' + esc(c.id) + '"><div class="ph">' + vis + (c.badge ? '<span class="badge">' + esc(c.badge) + '</span>' : '') + stock + '</div>' +
      '<div class="bd"><p class="br">' + esc(c.brand) + '</p><h3>' + (href ? '<a href="' + href + '">' + esc(c.name) + '</a>' : esc(c.name)) + '</h3><p class="cd">' + esc(cond(c)) + '</p>' +
      '<p class="price"><span class="m">월</span><span class="v">' + won(c.monthly_price) + '</span><span class="w">원~</span></p></div>' +
      '<button class="go" type="button" data-open="' + esc(c.id) + '">이 차로 견적 요청하기</button></article>';
  }

  function renderCars() {
    var grid = $('#carGrid'); if (!grid) return;
    var note = $('#searchNote');
    var limit = Number(grid.getAttribute('data-limit') || 0), size = Number(grid.getAttribute('data-paged') || 0);
    var onlyInstant = grid.getAttribute('data-filter') === 'instant';
    var q = state.q.replace(/\s/g, '').toLowerCase();
    var list = allCars.filter(function (c) {
      if (onlyInstant && !c.instant) return false;
      if (state.cat !== '전체' && c.category !== state.cat) return false;
      if (q && (fullName(c) + (c.trim || '')).replace(/\s/g, '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    if (state.sort === 'low') list.sort(function (a, b) { return a.monthly_price - b.monthly_price; });
    if (state.sort === 'high') list.sort(function (a, b) { return b.monthly_price - a.monthly_price; });
    if (note) {
      note.hidden = !q;
      if (q) note.textContent = '"' + state.q + '" 검색 결과 ' + list.length + '대' + (list.length ? '' : ' — 원하는 차가 없으면 상담으로 문의해 주세요.');
    }
    var total = list.length;
    if (limit) list = list.slice(0, limit);
    if (size) {
      var pages = Math.max(1, Math.ceil(total / size));
      if (state.page > pages) state.page = pages;
      list = list.slice((state.page - 1) * size, state.page * size);
      renderPager(total, size, state.page, function (p) { state.page = p; setQs({ page: p }); renderCars(); });
    }
    if (!list.length) {
      grid.innerHTML = '<p class="empty">' + (onlyInstant ? '지금 즉시출고 가능한 차량이 없어요. 원하는 차를 상담으로 문의해 주세요.' : allCars.length ? '조건에 맞는 차량이 없습니다. 상담으로 원하는 차를 문의하세요.' : '등록된 차량이 없습니다. 상담으로 원하는 차를 문의하세요.') + '</p>';
      return;
    }
    grid.innerHTML = list.map(carCard).join('');
  }

  function fillCarSelects() {
    $$('[data-car-select]').forEach(function (sel) {
      sel.innerHTML = '<option value="">상담 후 결정</option>' + allCars.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(fullName(c)) + '</option>';
      }).join('');
    });
  }

  function openCar(id) {
    var c = allCars.filter(function (x) { return String(x.id) === String(id); })[0];
    var dlg = $('#carModal');
    if (!c || !dlg) return;
    $('#mPhoto').innerHTML = carVisual(c) + (c.badge ? '<span class="badge">' + esc(c.badge) + '</span>' : '');
    $('#mBrand').textContent = c.brand || '';
    $('#mName').textContent = c.name;
    $('#mTrim').textContent = c.trim || '';
    $('#mPrice').textContent = won(c.monthly_price);
    $('#mTerm').textContent = c.term_text || '-';
    $('#mDeposit').textContent = c.deposit_text || '-';
    $('#mMileage').textContent = c.mileage_text || '-';
    $('#mCarId').value = c.id;
    var ms = $('#mSelf'); if (ms) ms.href = '/self-quote.html?car=' + encodeURIComponent(c.id);
    var msg = $('.form-msg', dlg); msg.textContent = ''; msg.className = 'form-msg';
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }


  /* ---------- 상담 신청 (모든 페이지 공통) ---------- */
  function normPhone(v) { return String(v || '').replace(/[^0-9]/g, ''); }
  function fmtPhone(d) { return d.length > 7 ? d.replace(/^(\d{3})(\d{3,4})(\d{4}).*/, '$1-$2-$3') : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d; }
  function carName(id) {
    var c = allCars.filter(function (x) { return String(x.id) === String(id); })[0];
    return c ? fullName(c) : '상담 후 결정';
  }

  /* 신청 접수 완료 창 */
  function showDone(demo) {
    var open = $('#carModal'); if (open && open.open) open.close();
    var d = $('#doneDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'doneDlg'; d.className = 'modal done-dlg'; d.setAttribute('aria-labelledby', 'doneTitle');
      d.innerHTML = '<div class="done-in"><span class="done-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>' +
        '<h2 id="doneTitle">신청이 접수됐어요</h2><p>담당자가 확인하고<br><b>30분 안에 바로 연락드릴게요.</b></p>' +
        '<button class="btn btn-pt" type="button" data-done-ok>확인</button></div>';
      document.body.appendChild(d);
      $('[data-done-ok]', d).addEventListener('click', function () { d.close(); });
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    }
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    $('[data-done-ok]', d).focus();
  }

  function bindForm(form) {
    var msg = $('.form-msg', form);
    var phone = $('input[name="phone"]', form);
    phone.addEventListener('input', function () { phone.value = fmtPhone(normPhone(phone.value).slice(0, 11)); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var name = String(fd.get('name') || '').trim();
      var tel = normPhone(fd.get('phone'));
      function fail(t, el) { msg.textContent = t; msg.className = 'form-msg err'; if (el) el.focus(); }
      if (!name) return fail('이름을 입력해 주세요.', $('input[name="name"]', form));
      if (!/^01[016789]\d{7,8}$/.test(tel)) return fail('휴대폰 번호를 정확히 입력해 주세요.', phone);
      var agree = $('input[name="agree"]', form);
      if (agree && !agree.checked) return fail('개인정보 수집·이용에 동의해 주세요.', agree);
      var carId = String(fd.get('car') || '');
      var payload = {
        kind: form.getAttribute('data-kind') || 'quote',
        name: name, phone: tel, customer_type: String(fd.get('customer_type') || '개인'),
        car_id: /^demo-/.test(carId) ? '' : carId, car_name: carName(carId), memo: String(fd.get('memo') || ''),
        company: String(fd.get('company') || ''), elapsed_ms: Date.now() - pageLoadedAt, agree: true,
        detail: { term: String(fd.get('term') || ''), deposit: String(fd.get('deposit') || ''), mileage: String(fd.get('mileage') || '') },
        source: visit.first.source || visit.sess.source, keyword: visit.first.keyword || visit.sess.keyword || '', landing: visit.first.landing || ''
      };
      var btn = $('button[type="submit"]', form);
      btn.disabled = true; msg.textContent = '접수 중입니다…'; msg.className = 'form-msg';
      // 페이지마다 더 넣을 내용(셀프견적 조건, 견적서 사진 등)
      Promise.resolve(form._prepare ? form._prepare(payload) : payload).then(function (p) {
        if (p && p.error) throw { user: p.error };
        if (!live) return new Promise(function (res) { setTimeout(function () { res({ ok: true, demo: true }); }, 500); });
        return fetch(LEAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })
          .then(function (r) { return r.json().catch(function () { return { ok: false }; }); });
      }).then(function (out) {
        if (out && out.ok) {
          form.reset(); resetSeg(form); if (form._done) form._done();
          showDone(out.demo);
          msg.textContent = '✓ 신청이 접수되었습니다. 담당자가 확인 후 바로 연락드리겠습니다.' + (out.demo ? ' (미리보기 모드: 실제로 저장되지 않음)' : '');
          msg.className = 'form-msg ok';
        } else {
          fail((out && out.message) || '접수 중 문제가 생겼습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.');
        }
      }).catch(function (err) { fail(err && err.user ? err.user : '네트워크 오류로 접수되지 않았습니다. 전화로 문의해 주세요.'); })
        .then(function () { btn.disabled = false; });
    });
  }
  function resetSeg(form) {
    $$('.seg button', form).forEach(function (b, i) { b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false'); });
    var h = $('input[name="customer_type"]', form); if (h) h.value = '개인';
  }

  /* 유튜브: 썸네일 먼저, 누르면 재생 */
  var vsTimer = null;
  function ytButton(id, title, tag) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', title + ' 영상 재생');
    b.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg)';
    b.innerHTML = '<span class="tag">' + tag + '</span><span class="play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg></span><span class="cap">' + esc(title) + '</span>';
    return b;
  }
  function ytFrame(id, title) {
    return '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0" title="' + esc(title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
  }
  function tagOf(title) { return /live|라이브/i.test(title || '') ? 'LIVE' : 'VIDEO'; }

  // 큰 영상: 여러 개면 배너처럼 넘어감 (재생을 누르면 자동 넘김 멈춤)
  function setupMainVideos(box, list) {
    if (vsTimer) { clearInterval(vsTimer); vsTimer = null; }
    box.innerHTML = ''; box.style.display = '';
    box.onclick = box.onmouseenter = box.onmouseleave = box.onfocusin = box.onfocusout = box.ontouchstart = box.ontouchend = null;
    list = (list || []).filter(function (x) { return x && x.id; }).slice(0, 5);
    if (!list.length) { box.style.display = 'none'; return; }
    var track = document.createElement('div');
    track.className = 'vs-track';
    box.appendChild(track);
    var slides = list.map(function (it, i) {
      var s = document.createElement('div');
      s.className = 'vs-slide';
      if (list.length > 1) { s.setAttribute('role', 'group'); s.setAttribute('aria-roledescription', 'slide'); s.setAttribute('aria-label', (i + 1) + ' / ' + list.length); }
      track.appendChild(s);
      return s;
    });
    var idx = 0, paused = false, played = false;
    function reset(i) {
      var it = list[i], title = it.title || '방송 영상', s = slides[i];
      s.innerHTML = '';
      var b = ytButton(it.id, title, tagOf(title));
      b.addEventListener('click', function () { played = true; s.innerHTML = ytFrame(it.id, title); });
      s.appendChild(b);
    }
    list.forEach(function (_, i) { reset(i); });
    if (list.length < 2) return;
    var nav = document.createElement('div');
    nav.className = 'vs-nav';
    nav.innerHTML = list.map(function (it, i) { return '<button class="vs-dot" type="button" data-vs-go="' + i + '" aria-label="' + (i + 1) + '번 영상 보기"' + (i ? '' : ' aria-current="true"') + '></button>'; }).join('');
    box.appendChild(nav);
    box.insertAdjacentHTML('beforeend', '<button class="vs-arrow prev" type="button" data-vs="prev" aria-label="이전 영상">‹</button><button class="vs-arrow next" type="button" data-vs="next" aria-label="다음 영상">›</button>');
    function go(n) {
      var prev = idx;
      idx = (n + list.length) % list.length;
      if (prev !== idx && $('iframe', slides[prev])) reset(prev); // 넘기면 보던 영상은 멈춤
      track.style.transform = 'translateX(' + (-idx * 100) + '%)';
      slides.forEach(function (s, i) { if (i === idx) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true'); var b = $('button', s); if (b) b.tabIndex = i === idx ? 0 : -1; });
      $$('.vs-dot', nav).forEach(function (d, i) { if (i === idx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    }
    go(0);
    box.onclick = function (e) {
      var a = e.target.closest('[data-vs]'), d = e.target.closest('[data-vs-go]');
      if (a) go(idx + (a.getAttribute('data-vs') === 'next' ? 1 : -1));
      if (d) go(Number(d.getAttribute('data-vs-go')));
    };
    box.onmouseenter = box.onfocusin = function () { paused = true; };
    box.onmouseleave = box.onfocusout = function () { paused = false; };
    var x0 = null;
    box.ontouchstart = function (e) { x0 = e.touches[0].clientX; paused = true; };
    box.ontouchend = function (e) {
      if (x0 !== null) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)); }
      x0 = null; paused = false;
    };
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) vsTimer = setInterval(function () { if (!paused && !played && !document.hidden) go(idx + 1); }, 6000);
  }

  function setupVideos(v) {
    v = v || cfg.videos || {};
    var main = Array.isArray(v.list) && v.list.length ? v.list : (v.live ? [{ id: v.live, title: v.liveTitle || '라이브 방송' }] : []);
    var live = $('[data-yt="live"]');
    if (live) setupMainVideos(live, main);
    var tv = $('#tv');  // 영상이 하나도 없으면 영상 구역 전체를 숨김 (빈 제목만 남지 않게)
    if (tv) tv.hidden = !main.length && !v.shorts;
    var box = $('[data-yt="shorts"]');
    if (!box) return;
    box.innerHTML = ''; box.style.display = '';
    if (!v.shorts) { box.style.display = 'none'; return; }
    var title = v.shortsTitle || '쇼츠';
    var b = ytButton(v.shorts, title, 'SHORTS');
    b.addEventListener('click', function () { box.innerHTML = ytFrame(v.shorts, title); });
    box.appendChild(b);
  }

  function setupReveal() {
    var els = $$('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en, i) {
        if (en.isIntersecting) { en.target.style.transitionDelay = (i % 4) * 0.08 + 's'; en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.12 });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- 중고렌트 ---------- */
  var SAMPLE_USED = [
    { id: 'u1', title: '현대 더 뉴 그랜저 2.5 가솔린 캘리그래피', manufacturer: '현대', model: '그랜저', year_month: '202305', mileage: 18000, fuel: '가솔린', color: '흰색', monthly_fee: 69, residual_month: 32, deposit_price: 0, advance_price: 0, photos: [], status: 'sale', contents: '미리보기용 예시 매물입니다.\n실제 매물은 엔카 수집기가 자동으로 올려요.', encar_url: '', created_at: '2026-12-14T09:00:00Z' },
    { id: 'u2', title: '기아 쏘렌토 4세대 하이브리드 1.6 시그니처', manufacturer: '기아', model: '쏘렌토', year_month: '202402', mileage: 9000, fuel: '하이브리드', color: '검정', monthly_fee: 85, residual_month: 44, deposit_price: 300, photos: [], status: 'sale', contents: '', encar_url: '', created_at: '2026-12-13T09:00:00Z' },
    { id: 'u3', title: '제네시스 G80 2.5T AWD', manufacturer: '제네시스', model: 'G80', year_month: '202211', mileage: 31000, fuel: '가솔린', color: '회색', monthly_fee: 98, residual_month: 18, photos: [], status: 'sale', contents: '', encar_url: '', created_at: '2026-12-12T09:00:00Z' },
    { id: 'u4', title: '테슬라 모델3 롱레인지', manufacturer: '테슬라', model: '모델3', year_month: '202209', mileage: 42000, fuel: '전기', color: '흰색', monthly_fee: 72, residual_month: 10, photos: [], status: 'sold', sold_at: '2026-12-10T09:00:00Z', contents: '', encar_url: '', created_at: '2026-12-01T09:00:00Z' }
  ];
  var USED_SIZE = 12;
  var uState = { status: 'sale', q: '', sort: 'new', page: 1 };
  function ym(v) { v = String(v || ''); return v.length >= 6 ? v.slice(0, 4) + '년 ' + Number(v.slice(4, 6)) + '월식' : v; }
  function km(v) { if (v == null) return ''; return v >= 10000 ? (Math.round(v / 1000) / 10) + '만km' : won(v) + 'km'; }
  function man(v) { return v == null || v === '' ? '' : Number(v) === 0 ? '없음' : won(v) + '만원'; }
  function usedType(u) { return /suv|쏘렌토|싼타페|팰리세이드|투싼|스포티지|모델y|gv70|gv80|카니발|qm6|토레스/i.test((u.title || '') + (u.model || '')) ? 'suv' : 'sedan'; }
  function usedPhoto(u, eager) {
    var src = u.thumb || (u.photos || [])[0];
    return src ? '<img src="' + esc(src) + '" alt="' + esc(u.title) + '"' + (eager ? '' : ' loading="lazy"') + '>' : carSvg(usedType(u));
  }
  function usedCard(u) {
    var sold = u.status === 'sold';
    var specs = [ym(u.year_month), km(u.mileage), u.fuel].filter(Boolean).join(' · ');
    return '<a class="card ucard lift' + (sold ? ' sold' : '') + '" href="/used-car.html?id=' + encodeURIComponent(u.id) + '">' +
      '<div class="ph photo"><div class="in">' + usedPhoto(u) + '</div>' + (sold ? '<span class="sold-tag">판매완료</span>' : (u.residual_month ? '<span class="badge">잔여 ' + Number(u.residual_month) + '개월</span>' : '')) + '</div>' +
      '<div class="bd"><h3>' + esc(u.title) + '</h3><p class="cd">' + esc(specs) + '</p>' +
      '<p class="price"><span class="m">월</span><span class="v">' + (u.monthly_fee ? won(u.monthly_fee) : '-') + '</span><span class="w">만원</span></p>' +
      (u.deposit_price || u.advance_price ? '<p class="cd">' + esc([u.deposit_price ? '보증금 ' + man(u.deposit_price) : '', u.advance_price ? '선납금 ' + man(u.advance_price) : ''].filter(Boolean).join(' · ')) + '</p>' : '') +
      '</div></a>';
  }
  function sbList(path, from, to) {
    return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + path, { headers: { apikey: cfg.supabaseAnonKey, Prefer: 'count=exact', 'Range-Unit': 'items', Range: from + '-' + to } })
      .then(function (r) {
        if (!r.ok && r.status !== 206 && r.status !== 416) throw new Error('HTTP ' + r.status);
        var total = Number(String(r.headers.get('content-range') || '*/0').split('/')[1]) || 0;
        return (r.status === 416 ? Promise.resolve([]) : r.json()).then(function (rows) { return { rows: rows, total: total }; });
      });
  }
  function usedQuery(st) {
    var p = 'used_cars?select=*&visible=eq.true&status=eq.' + st;
    var q = uState.q.replace(/[^0-9A-Za-z가-힣 ]/g, '').trim();
    if (q) p += '&or=(title.ilike.*' + encodeURIComponent(q) + '*,model.ilike.*' + encodeURIComponent(q) + '*)';
    var order = uState.sort === 'low' ? 'monthly_fee.asc.nullslast' : uState.sort === 'short' ? 'residual_month.asc.nullslast' : st === 'sold' ? 'sold_at.desc.nullslast' : 'sort.asc,created_at.desc';
    return p + '&order=' + order;
  }
  function demoUsed(st) {
    var q = uState.q.replace(/\s/g, '');
    var l = SAMPLE_USED.filter(function (u) { return u.status === st && (!q || (u.title + u.model).replace(/\s/g, '').indexOf(q) >= 0); });
    if (uState.sort === 'low') l.sort(function (a, b) { return a.monthly_fee - b.monthly_fee; });
    if (uState.sort === 'short') l.sort(function (a, b) { return a.residual_month - b.residual_month; });
    return l;
  }
  function loadUsed() {
    var grid = $('#usedGrid'), note = $('#usedNote');
    var from = (uState.page - 1) * USED_SIZE, to = from + USED_SIZE - 1;
    var req = live ? sbList(usedQuery(uState.status), from, to)
      : Promise.resolve((function () { var l = demoUsed(uState.status); return { rows: l.slice(from, to + 1), total: l.length }; })());
    grid.setAttribute('aria-busy', 'true');
    req.then(function (res) {
      note.hidden = !uState.q;
      if (uState.q) note.textContent = '"' + uState.q + '" 검색 결과 ' + res.total + '대';
      grid.innerHTML = res.rows.length ? res.rows.map(usedCard).join('')
        : '<p class="empty">' + (uState.status === 'sold' ? '판매완료된 매물이 없어요.' : '지금 판매중인 중고렌트 매물이 없어요. 원하는 차를 상담으로 문의해 주세요.') + '</p>';
      renderPager(res.total, USED_SIZE, uState.page, function (p) { uState.page = p; setQs({ page: p }); loadUsed(); });
    }).catch(function () { grid.innerHTML = '<p class="empty">매물을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'; })
      .then(function () { grid.removeAttribute('aria-busy'); });
  }
  function loadUsedCounts() {
    ['sale', 'sold'].forEach(function (st) {
      var el = $('[data-cnt="' + st + '"]'); if (!el) return;
      var p = live ? sbList('used_cars?select=id&visible=eq.true&status=eq.' + st, 0, 0).then(function (r) { return r.total; }) : Promise.resolve(demoUsed(st).length);
      p.then(function (n) { el.textContent = n; }).catch(function () {});
    });
  }
  function setupUsedList() {
    uState.status = qs('tab') === 'sold' ? 'sold' : 'sale';
    uState.q = qs('q'); uState.sort = qs('sort') || 'new'; uState.page = Math.max(1, Number(qs('page')) || 1);
    $('#uq').value = uState.q; $('#usort').value = uState.sort;
    $$('[data-ustatus]').forEach(function (t) {
      t.setAttribute('aria-selected', t.getAttribute('data-ustatus') === uState.status ? 'true' : 'false');
      t.addEventListener('click', function () {
        uState.status = t.getAttribute('data-ustatus'); uState.page = 1;
        $$('[data-ustatus]').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
        setQs({ tab: uState.status === 'sold' ? 'sold' : '', page: 1 }); loadUsed();
      });
    });
    $('#usedSearch').addEventListener('submit', function (e) { e.preventDefault(); uState.q = $('#uq').value.trim(); uState.page = 1; setQs({ q: uState.q, page: 1 }); loadUsed(); });
    $('#usort').addEventListener('change', function () { uState.sort = this.value; uState.page = 1; setQs({ sort: uState.sort === 'new' ? '' : uState.sort, page: 1 }); loadUsed(); });
    loadUsedCounts(); loadUsed();
  }

  function setupUsedDetail() {
    var box = $('#usedDetail'), id = qs('id');
    var req = live ? (/^[0-9a-f-]{36}$/i.test(id) ? sb('used_cars?select=*&visible=eq.true&id=eq.' + id) : Promise.resolve([]))
      : Promise.resolve(SAMPLE_USED.filter(function (u) { return u.id === id; }));
    req.then(function (rows) {
      var u = rows[0];
      if (!u) { box.innerHTML = '<p class="empty">찾는 매물이 없어요. 판매가 끝났거나 내려간 매물일 수 있어요. <a href="/used.html">목록으로</a></p>'; return; }
      document.title = u.title + ' | 중고렌트';
      var sold = u.status === 'sold', photos = u.photos || [];
      var rowsHtml = [['연식', ym(u.year_month)], ['주행거리', km(u.mileage)], ['연료', u.fuel], ['색상', u.color],
        ['월 납입금', u.monthly_fee ? '월 ' + man(u.monthly_fee) : ''], ['남은 기간', u.residual_month ? u.residual_month + '개월' : ''],
        ['보증금', man(u.deposit_price)], ['선납금', man(u.advance_price)]].filter(function (r) { return r[1]; })
        .map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('');
      box.innerHTML =
        '<div class="ud-gal">' +
          '<div class="ud-main">' + (photos[0] ? '<img id="udMain" src="' + esc(photos[0]) + '" alt="' + esc(u.title) + ' 사진 1">' : carSvg(usedType(u))) + (sold ? '<span class="sold-tag big">판매완료</span>' : '') + '</div>' +
          (photos.length > 1 ? '<div class="ud-thumbs" role="list">' + photos.map(function (p, i) { return '<button type="button" role="listitem" data-ph="' + i + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="사진 ' + (i + 1) + ' 보기"><img src="' + esc(p) + '" alt="" loading="lazy"></button>'; }).join('') + '</div>' : '') +
        '</div>' +
        '<div class="ud-info">' +
          '<p class="eyebrow">중고렌트 · 승계</p><h1 class="ud-title">' + esc(u.title) + '</h1>' +
          (u.one_line ? '<p class="muted" style="margin:6px 0 0">' + esc(u.one_line) + '</p>' : '') +
          '<p class="price big"><span class="m">월</span><span class="v">' + (u.monthly_fee ? won(u.monthly_fee) : '-') + '</span><span class="w">만원</span></p>' +
          '<table class="m-tbl"><tbody>' + rowsHtml + '</tbody></table>' +
          (u.encar_url ? '<p style="margin:12px 0 0"><a class="ext" href="' + esc(u.encar_url) + '" target="_blank" rel="noopener nofollow">엔카에서 이 매물 보기 ↗</a></p>' : '') +
          '<form class="lead-form ud-form" data-kind="used" aria-label="이 매물 문의" novalidate>' +
            '<p class="k">' + (sold ? '판매완료된 매물이에요. 비슷한 차를 찾아 드릴게요' : '이 매물 바로 문의하기') + '</p>' +
            '<input type="hidden" name="customer_type" value="개인">' +
            '<div class="row2"><label class="fld">이름<input name="name" type="text" autocomplete="name" placeholder="홍길동" maxlength="20" required></label>' +
            '<label class="fld">연락처<input name="phone" type="tel" autocomplete="tel" inputmode="numeric" placeholder="010-0000-0000" maxlength="13" required></label></div>' +
            '<label class="hp" aria-hidden="true">회사<input name="company" tabindex="-1" autocomplete="off"></label>' +
            '<label class="agree"><input type="checkbox" name="agree" value="1" required><span><a href="/privacy.html" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label>' +
            '<button class="btn btn-pt" type="submit">' + (sold ? '비슷한 차 상담 신청' : '이 차 문의하기') + '</button><p class="form-msg" role="status"></p>' +
          '</form>' +
        '</div>' +
        (u.contents ? '<div class="ud-desc"><h2 class="sq-t">판매자 소개</h2><div class="pre">' + esc(u.contents) + '</div></div>' : '');
      var f = $('.ud-form', box);
      f._prepare = function (p) { p.used_car_id = live ? u.id : ''; p.car_name = u.title; if (sold) p.memo = ('[판매완료 매물 보고 문의] ' + p.memo).trim(); return p; };
      bindForm(f);
      var thumbs = $('.ud-thumbs', box);
      if (thumbs) thumbs.addEventListener('click', function (e) {
        var b = e.target.closest('[data-ph]'); if (!b) return;
        var i = Number(b.getAttribute('data-ph'));
        $('#udMain').src = photos[i]; $('#udMain').alt = u.title + ' 사진 ' + (i + 1);
        $$('[data-ph]', thumbs).forEach(function (x) { if (x === b) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
      });
    }).catch(function () { box.innerHTML = '<p class="empty">매물을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'; });
  }

  /* ---------- 신차 상세 ---------- */
  function setupCarDetail() {
    var box = $('#carDetail'), id = qs('id');
    var req = live ? (/^[0-9a-f-]{36}$/i.test(id) ? sb('cars?select=*&visible=eq.true&id=eq.' + id) : Promise.resolve([]))
      : Promise.resolve(SAMPLE_CARS.filter(function (c) { return c.id === id; }));
    req.then(function (rows) {
      var c = rows[0];
      if (!c) { box.innerHTML = '<p class="empty">찾는 차량이 없어요. 판매가 끝났거나 내려간 차량일 수 있어요. <a href="/cars.html">목록으로</a></p>'; return; }
      var info = c.sk_info || {};
      document.title = fullName(c) + ' 장기렌트 | ' + (document.title.split('|')[1] || '').trim();
      if (c.instant) { var back = $('#carBack'); if (back) { back.href = '/instant.html'; back.textContent = '← 즉시출고 목록'; } }
      var specs = [['출고가', info.factory_price ? won(info.factory_price) + '원' : ''], ['연료', info.fuel], ['연식', info.year ? info.year + '년형' : ''],
        ['인승', info.seats ? info.seats + '인승' : ''], ['배기량', info.engine_cc ? Number(info.engine_cc).toLocaleString('ko-KR') + 'cc' : ''], ['구동', info.drive],
        ['대표 색상', info.color], ['계약 기간', c.term_text], ['즉시출고', c.instant ? (c.stock ? c.stock + '대 남음' : '가능') : '']]
        .filter(function (r) { return r[1]; }).map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('');
      var conds = (info.conditions || []).map(function (g, gi) {
        return '<fieldset class="cd-opt"><legend>' + esc(g.name) + '</legend><div>' + g.options.map(function (o, oi) {
          return '<button type="button" aria-pressed="false" data-g="' + gi + '" data-o="' + oi + '">' + esc(o) + '</button>';
        }).join('') + '</div></fieldset>';
      }).join('');
      box.innerHTML =
        '<div class="ud-gal"><div class="ud-main cd-main">' + carVisual(c) + (c.instant ? '<span class="cd-fast">즉시출고</span>' : '') + '</div>' +
          (conds ? '<div class="cd-conds"><h2 class="sq-t">원하는 조건을 골라 주세요 <small class="muted">(선택)</small></h2>' + conds +
            '<p class="muted cd-note">고른 조건은 견적 요청에 같이 보내져요. 조건마다 월 금액이 달라져서 정확한 금액은 상담에서 안내해 드려요.</p></div>' : '') +
        '</div>' +
        '<div class="ud-info">' +
          '<p class="eyebrow">' + (c.instant ? '즉시출고 · ' : '') + '신차 장기렌트</p><h1 class="ud-title">' + esc(fullName(c)) + '</h1>' +
          (c.trim ? '<p class="muted" style="margin:6px 0 0">' + esc(c.trim) + '</p>' : '') +
          ((info.tags || []).length ? '<p class="cd-tags">' + info.tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</p>' : '') +
          '<p class="price big"><span class="m">월</span><span class="v">' + won(c.monthly_price) + '</span><span class="w">원~</span></p>' +
          '<p class="muted cd-note">' + esc([c.term_text ? c.term_text + ' 기준' : '', c.source === 'skdirect' ? '기본 조건' : cond(c)].filter(Boolean).join(' · ')) + '</p>' +
          (specs ? '<table class="m-tbl"><tbody>' + specs + '</tbody></table>' : '') +
          '<form class="lead-form ud-form" data-kind="quote" aria-label="이 차 견적 요청" novalidate>' +
            '<p class="k">이 차로 견적 받기</p>' +
            '<input type="hidden" name="customer_type" value="개인">' +
            '<div class="row2"><label class="fld">이름<input name="name" type="text" autocomplete="name" placeholder="홍길동" maxlength="20" required></label>' +
            '<label class="fld">연락처<input name="phone" type="tel" autocomplete="tel" inputmode="numeric" placeholder="010-0000-0000" maxlength="13" required></label></div>' +
            '<label class="fld">문의 내용 (선택)<textarea name="memo" rows="2" maxlength="150" placeholder="궁금한 점을 적어주세요"></textarea></label>' +
            '<label class="hp" aria-hidden="true">회사<input name="company" tabindex="-1" autocomplete="off"></label>' +
            '<label class="agree"><input type="checkbox" name="agree" value="1" required><span><a href="/privacy.html" target="_blank" rel="noopener">개인정보 수집·이용</a>에 동의합니다 (필수)</span></label>' +
            '<button class="btn btn-pt" type="submit">이 조건으로 견적 받기</button><p class="form-msg" role="status"></p>' +
          '</form>' +
        '</div>';
      var pick = {};
      var condBox = $('.cd-conds', box);
      if (condBox) condBox.addEventListener('click', function (e) {
        var b = e.target.closest('[data-g]'); if (!b) return;
        var g = b.getAttribute('data-g'), on = b.getAttribute('aria-pressed') !== 'true';
        $$('[data-g="' + g + '"]', condBox).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) pick[g] = info.conditions[g].name.replace(/\s*조건$/, '') + ': ' + b.textContent; else delete pick[g];
      });
      var f = $('.ud-form', box);
      f._prepare = function (p) {
        p.car_id = live ? c.id : ''; p.car_name = fullName(c);
        var want = Object.keys(pick).map(function (k) { return pick[k]; }).join(', ');
        if (want) p.memo = ('[희망 조건] ' + want + (p.memo ? ' / ' + p.memo : '')).slice(0, 200);
        return p;
      };
      bindForm(f);
    }).catch(function () { box.innerHTML = '<p class="empty">차량 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>'; });
  }

  /* ---------- 셀프 견적 ---------- */
  var sq = { car: null, pick: {} };
  function sqRows(c) {
    var t = Array.isArray(c.price_table) ? c.price_table.filter(function (r) { return r && r.monthly > 0; }) : [];
    return t.length ? t : [{ term: c.term_text || '', deposit: c.deposit_text || '', mileage: c.mileage_text || '', monthly: c.monthly_price, base: true }];
  }
  function uniq(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }
  function sqRender() {
    var c = sq.car, opts = $('#sqOpts');
    $('#sqCarCard').innerHTML = c ? '<div class="ph"><div class="in">' + carVisual(c) + '</div></div><div><p class="br">' + esc(c.brand) + '</p><p class="nm">' + esc(c.name) + '</p><p class="muted">' + esc(c.trim || '') + '</p></div>' : '';
    if (!c) { opts.innerHTML = '<p class="muted">먼저 차량을 골라 주세요.</p>'; $('#sqMonthly').textContent = '-'; $('#sqCond').textContent = ''; return; }
    var rows = sqRows(c), p = sq.pick;
    var keys = [['term', '계약 기간'], ['deposit', '선수금 · 보증금'], ['mileage', '연 주행거리']];
    // 앞에서 고른 조건에 맞는 것만 다음 칸에 보여줌
    var html = '', pool = rows;
    keys.forEach(function (k) {
      var vals = uniq(pool.map(function (r) { return r[k[0]]; }));
      if (!vals.length) return;
      if (vals.indexOf(p[k[0]]) < 0) p[k[0]] = vals[0];
      html += '<fieldset class="sq-opt"><legend>' + k[1] + '</legend><div>' + vals.map(function (v) {
        return '<button type="button" data-sq="' + k[0] + '" data-v="' + esc(v) + '" aria-pressed="' + (v === p[k[0]]) + '">' + esc(v) + '</button>';
      }).join('') + '</div></fieldset>';
      pool = pool.filter(function (r) { return r[k[0]] === p[k[0]]; });
    });
    opts.innerHTML = html + (rows[0].base ? '<p class="muted" style="font-size:13px;margin:10px 0 0">이 차는 대표 조건만 등록돼 있어요. 다른 조건은 신청하시면 맞춰서 안내드려요.</p>' : '');
    var row = pool[0] || rows[0];
    $('#sqMonthly').textContent = won(row.monthly) + (row.base ? '~' : '');
    $('#sqCond').textContent = [row.term, row.deposit, row.mileage].filter(Boolean).join(' · ');
    sq.row = row;
  }
  function setupSelf() {
    var sel = $('#sqCar');
    var groups = {};
    allCars.forEach(function (c) { (groups[c.brand || '기타'] = groups[c.brand || '기타'] || []).push(c); });
    sel.innerHTML = '<option value="">차량을 골라 주세요</option>' + Object.keys(groups).map(function (b) {
      return '<optgroup label="' + esc(b) + '">' + groups[b].map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name + (c.trim ? ' · ' + c.trim : '')) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
    var pre = qs('car');
    if (pre && allCars.some(function (c) { return String(c.id) === pre; })) sel.value = pre;
    function pick() { sq.car = allCars.filter(function (c) { return String(c.id) === sel.value; })[0] || null; sq.pick = {}; sqRender(); }
    sel.addEventListener('change', function () { setQs({ car: sel.value }); pick(); });
    $('#sqOpts').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sq]'); if (!b) return;
      sq.pick[b.getAttribute('data-sq')] = b.getAttribute('data-v');
      // 앞 조건을 바꾸면 뒤 조건은 다시 고르게
      var order = ['term', 'deposit', 'mileage'], i = order.indexOf(b.getAttribute('data-sq'));
      order.slice(i + 1).forEach(function (k) { delete sq.pick[k]; });
      sqRender();
    });
    var f = $('.lead-form[data-kind="self"]');
    f._prepare = function (p) {
      if (!sq.car) return { error: '차량을 먼저 골라 주세요.' };
      p.car_id = /^demo-/.test(sq.car.id) ? '' : sq.car.id; p.car_name = fullName(sq.car);
      p.detail = { term: sq.row.term, deposit: sq.row.deposit, mileage: sq.row.mileage, monthly: sq.row.monthly };
      return p;
    };
    pick();
  }

  /* ---------- 견적 검증: 사진 줄여서 보내기 ---------- */
  var vfFiles = [];
  function shrinkImage(file) {
    return new Promise(function (ok, no) {
      if (!/^image\//.test(file.type)) return no(new Error('type'));
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 1600 / Math.max(img.width, img.height));
        var cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url); ok(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('decode')); };
      img.src = url;
    });
  }
  function vfPaint() {
    $('#vfThumbs').innerHTML = vfFiles.map(function (d, i) { return '<figure><img src="' + d + '" alt="견적서 사진 ' + (i + 1) + '"><button type="button" data-vf-del="' + i + '" aria-label="사진 ' + (i + 1) + ' 빼기">×</button></figure>'; }).join('');
    $('#vfDrop').classList.toggle('hidden', vfFiles.length >= 3);
  }
  function setupVerify() {
    var input = $('#vfFiles'), f = $('.lead-form[data-kind="verify"]'), msg = $('.form-msg', f);
    input.addEventListener('change', function () {
      var list = Array.prototype.slice.call(input.files || []).slice(0, 3 - vfFiles.length);
      msg.textContent = list.length ? '사진 준비 중…' : ''; msg.className = 'form-msg';
      Promise.all(list.map(function (fl) { return shrinkImage(fl).catch(function () { return null; }); })).then(function (out) {
        var bad = out.filter(function (x) { return !x; }).length;
        vfFiles = vfFiles.concat(out.filter(Boolean)).slice(0, 3); vfPaint(); input.value = '';
        msg.textContent = bad ? '열 수 없는 파일 ' + bad + '개는 뺐어요 (jpg·png 사진만 가능)' : '';
      });
    });
    $('#vfThumbs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-vf-del]'); if (!b) return;
      vfFiles.splice(Number(b.getAttribute('data-vf-del')), 1); vfPaint();
    });
    f._prepare = function (p) {
      if (!vfFiles.length) return { error: '견적서 사진을 1장 이상 올려 주세요.' };
      p.files = vfFiles.map(function (d) { return { data: d }; });
      return p;
    };
    f._done = function () { vfFiles = []; vfPaint(); };
  }

  /* ---------- 공통 화면 동작 ---------- */
  function setupUi() {
    var burger = $('.burger'), mnav = $('#mnav');
    if (burger) burger.addEventListener('click', function () {
      var open = mnav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    if (mnav) $$('a', mnav).forEach(function (a) { a.addEventListener('click', function () { mnav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }); });

    $$('.tab[data-cat]').forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.tab[data-cat]').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
        state.cat = t.getAttribute('data-cat'); state.page = 1; setQs({ cat: state.cat === '전체' ? '' : state.cat, page: 1 }); renderCars();
      });
    });
    var sortSel = $('#sort');
    if (sortSel) sortSel.addEventListener('change', function () { state.sort = sortSel.value; state.page = 1; setQs({ sort: state.sort === 'rec' ? '' : state.sort, page: 1 }); renderCars(); });

    // 헤더 검색: 신차 목록 페이지에선 바로 거르고, 다른 페이지에선 신차 목록으로 이동
    var q = $('#q'), listHere = $('#carGrid[data-paged]');
    if (q) {
      q.value = (PAGE === 'cars' || PAGE === 'instant') ? qs('q') : '';
      $('#searchForm').addEventListener('submit', function (e) {
        if (!listHere) return; // 기본 동작: /cars.html?q=…
        e.preventDefault(); state.q = q.value.trim(); state.page = 1; state.cat = '전체';
        $$('.tab[data-cat]').forEach(function (x) { x.setAttribute('aria-selected', x.getAttribute('data-cat') === '전체' ? 'true' : 'false'); });
        setQs({ q: state.q, cat: '', page: 1 }); renderCars();
      });
      q.addEventListener('input', function () { if (listHere && !q.value.trim() && state.q) { state.q = ''; setQs({ q: '' }); renderCars(); } });
    }

    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-open]');
      if (o) { openCar(o.getAttribute('data-open')); return; }
      // 신차 카드: 카드 어디를 눌러도 견적 창 (링크는 그대로 이동)
      var cardEl = e.target.closest('[data-card]');
      if (cardEl && !e.target.closest('a')) { openCar(cardEl.getAttribute('data-card')); return; }
      var g = e.target.closest('[data-goto]');
      if (g) { var t = document.getElementById(g.getAttribute('data-goto')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); else location.href = '/#' + g.getAttribute('data-goto'); return; }
      var s = e.target.closest('.seg button');
      if (s) {
        var form = s.closest('form');
        $$('.seg button', form).forEach(function (b) { b.setAttribute('aria-pressed', b === s ? 'true' : 'false'); });
        $('input[name="customer_type"]', form).value = s.getAttribute('data-type');
      }
    });
    var dlg = $('#carModal');
    if (dlg) {
      $('[data-close]', dlg).addEventListener('click', function () { dlg.close(); });
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    }
    $$('.lead-form').forEach(function (f) { if (!f.closest('#usedDetail')) bindForm(f); });
  }

  function show(cars) {
    allCars = cars || [];
    renderBanner(allCars); renderCars(); fillCarSelects();
    if (PAGE === 'self') setupSelf();
  }

  function init() {
    fillStatic();
    trackVisit();
    // 목록 페이지: 주소의 조건(분류·검색·정렬·페이지)을 그대로 이어받음
    state.cat = ['국산', '수입', '전기'].indexOf(qs('cat')) >= 0 ? qs('cat') : '전체';
    state.q = qs('q'); state.sort = qs('sort') || 'rec'; state.page = Math.max(1, Number(qs('page')) || 1);
    $$('.tab[data-cat]').forEach(function (t) { t.setAttribute('aria-selected', t.getAttribute('data-cat') === state.cat ? 'true' : 'false'); });
    if ($('#sort')) $('#sort').value = state.sort;
    setupUi();
    if ($('[data-yt]')) setupVideos();
    setupReveal();
    var qTheme = qs('theme');
    if (qTheme) applyTheme(qTheme);
    if (PAGE === 'verify') setupVerify();
    if (live) sb('site_public?select=*').then(function (r) {
      var row = r && r[0];
      if (row && qTheme) row.theme = qTheme;
      applySite(row);
    }).catch(function () {});
    if (PAGE === 'used') return setupUsedList();
    if (PAGE === 'used-car') return setupUsedDetail();
    if (PAGE === 'car') return setupCarDetail();
    if (!$('#carGrid') && !$('[data-car-select]') && PAGE !== 'self' && !$('#banner')) return;
    if (!live) { show(SAMPLE_CARS); return; }
    sb('cars?select=*&visible=eq.true&order=sort.asc,created_at.desc').then(show).catch(function () {
      var g = $('#carGrid'); if (g) g.innerHTML = '<p class="empty">차량 정보를 불러오지 못했습니다. 상담으로 문의해 주세요.</p>';
      renderBanner([]);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
