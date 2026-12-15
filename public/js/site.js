/* 신차렌트 홈페이지 — 고객 화면 동작 */
(function () {
  'use strict';
  var cfg = window.SITE_CONFIG || {};
  var live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  var LEAD_URL = '/api/lead';
  var THEMES = ['blue', 'ice', 'charcoal', 'mono', 'midnight'];
  var LEGACY = { dark: 'midnight', bright: 'blue' };
  var pageLoadedAt = Date.now();
  var allCars = [];
  var state = { cat: '전체', q: '' };

  var SAMPLE_CARS = [
    { id: 'demo-1', brand: 'KIA', name: '쏘렌토 하이브리드', trim: '1.6T 노블레스', category: '국산', monthly_price: 450000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '즉시출고', body_type: 'suv', featured: true },
    { id: 'demo-2', brand: 'TESLA', name: '모델Y', trim: 'RWD · 전기 · 5인승', category: '전기', monthly_price: 500000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '전기차', body_type: 'suv', featured: true },
    { id: 'demo-3', brand: 'BMW', name: '520i M 스포츠', trim: '가솔린 · 2.0', category: '수입', monthly_price: 790000, term_text: '48개월', deposit_text: '선수금 20%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan', featured: true },
    { id: 'demo-4', brand: 'HYUNDAI', name: '그랜저', trim: '2.5 가솔린 캘리그래피', category: '국산', monthly_price: 590000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan' },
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
    if ('video_main_id' in row) {
      setupVideos({ list: row.video_main_list, live: row.video_main_id, liveTitle: row.video_main_title, shorts: row.video_shorts_id, shortsTitle: row.video_shorts_title });
    }
    if (row.show_stats) {
      $('[data-stat="quotes"]').textContent = won(row.stat_quotes);
      $('[data-stat="month"]').textContent = won(row.stat_month);
      $('[data-stat="total"]').textContent = won(row.stat_total);
      $('#stats').hidden = false;
    }
  }

  function fillStatic() {
    $$('[data-brand]').forEach(function (el) { if (cfg.brand) el.textContent = cfg.brand; });
    $$('[data-brand-sub]').forEach(function (el) { el.textContent = cfg.brandSub || ''; el.hidden = !cfg.brandSub; });
    $$('[data-brand-partner]').forEach(function (el) { el.textContent = cfg.brandPartner || ''; el.hidden = !cfg.brandPartner; if (el.nextElementSibling) el.nextElementSibling.hidden = !cfg.brandPartner; });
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
    var list = cars.filter(function (x) { return x.featured; }).slice(0, 5);
    if (!list.length && cars[0]) list = [cars[0]];
    if (!list.length) {
      track.innerHTML = '<div class="bn-slide"><div class="bn-copy">' + (cfg.dealerBadge ? '<span class="dealer"><i aria-hidden="true">✓</i><span data-dealer>' + esc(cfg.dealerBadge) + '</span></span>' : '') + '<span class="chip"><i></i>신차 장기렌트</span><p class="nm">원하는 차,<br>월 얼마인지 알려드려요</p><a class="btn btn-pt" href="#apply">무료 견적 받기 →</a></div></div>';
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

  function renderCars() {
    var grid = $('#carGrid'), note = $('#searchNote');
    var q = state.q.replace(/\s/g, '').toLowerCase();
    var list = allCars.filter(function (c) {
      if (state.cat !== '전체' && c.category !== state.cat) return false;
      if (q && (fullName(c) + c.trim).replace(/\s/g, '').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    note.hidden = !q;
    if (q) note.textContent = '"' + state.q + '" 검색 결과 ' + list.length + '대' + (list.length ? '' : ' — 원하는 차가 없으면 상담으로 문의해 주세요.');
    if (!list.length) { grid.innerHTML = '<p class="empty">' + (allCars.length ? '조건에 맞는 차량이 없습니다. 상담으로 원하는 차를 문의하세요.' : '등록된 특판 차량이 없습니다. 상담으로 원하는 차를 문의하세요.') + '</p>'; return; }
    grid.innerHTML = list.map(function (c) {
      return '<article class="card lift"><div class="ph"><div class="in">' + carVisual(c) + '</div>' + (c.badge ? '<span class="badge">' + esc(c.badge) + '</span>' : '') + '</div>' +
        '<div class="bd"><p class="br">' + esc(c.brand) + '</p><h3>' + esc(c.name) + '</h3><p class="cd">' + esc(cond(c)) + '</p>' +
        '<p class="price"><span class="m">월</span><span class="v">' + won(c.monthly_price) + '</span><span class="w">원~</span></p></div>' +
        '<button class="go" type="button" data-open="' + esc(c.id) + '">이 차로 견적 요청하기</button></article>';
    }).join('');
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
    var msg = $('.form-msg', dlg); msg.textContent = ''; msg.className = 'form-msg';
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  /* 상담 신청 */
  function normPhone(v) { return String(v || '').replace(/[^0-9]/g, ''); }
  function fmtPhone(d) { return d.length > 7 ? d.replace(/^(\d{3})(\d{3,4})(\d{4}).*/, '$1-$2-$3') : d.length > 3 ? d.slice(0, 3) + '-' + d.slice(3) : d; }
  function carName(id) {
    var c = allCars.filter(function (x) { return String(x.id) === String(id); })[0];
    return c ? fullName(c) : '상담 후 결정';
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
        name: name, phone: tel, customer_type: String(fd.get('customer_type') || '개인'),
        car_id: /^demo-/.test(carId) ? '' : carId, car_name: carName(carId), memo: String(fd.get('memo') || ''),
        company: String(fd.get('company') || ''), elapsed_ms: Date.now() - pageLoadedAt, agree: true
      };
      var btn = $('button[type="submit"]', form);
      btn.disabled = true; msg.textContent = '접수 중입니다…'; msg.className = 'form-msg';
      var req = live ? fetch(LEAD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
        : new Promise(function (res) { setTimeout(function () { res({ ok: true, demo: true }); }, 500); });
      req.then(function (out) {
        if (out && out.ok) {
          form.reset(); resetSeg(form);
          msg.textContent = '✓ 신청이 접수되었습니다. 담당자가 확인 후 바로 연락드리겠습니다.' + (out.demo ? ' (미리보기 모드: 실제로 저장되지 않음)' : '');
          msg.className = 'form-msg ok';
        } else {
          fail((out && out.message) || '접수 중 문제가 생겼습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.');
        }
      }).catch(function () { fail('네트워크 오류로 접수되지 않았습니다. 전화로 문의해 주세요.'); })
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

  function setupUi() {
    var burger = $('.burger'), mnav = $('#mnav');
    burger.addEventListener('click', function () {
      var open = mnav.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('a', mnav).forEach(function (a) { a.addEventListener('click', function () { mnav.classList.remove('open'); burger.setAttribute('aria-expanded', 'false'); }); });

    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.tab').forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); });
        state.cat = t.getAttribute('data-cat'); renderCars();
      });
    });
    var q = $('#q');
    $('#searchForm').addEventListener('submit', function (e) {
      e.preventDefault(); state.q = q.value.trim(); renderCars();
      $('#cars').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    q.addEventListener('input', function () { if (!q.value.trim() && state.q) { state.q = ''; renderCars(); } });

    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-open]');
      if (o) { openCar(o.getAttribute('data-open')); return; }
      var g = e.target.closest('[data-goto]');
      if (g) { var t = document.getElementById(g.getAttribute('data-goto')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      var s = e.target.closest('.seg button');
      if (s) {
        var form = s.closest('form');
        $$('.seg button', form).forEach(function (b) { b.setAttribute('aria-pressed', b === s ? 'true' : 'false'); });
        $('input[name="customer_type"]', form).value = s.getAttribute('data-type');
      }
    });
    var dlg = $('#carModal');
    $('[data-close]', dlg).addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    $$('.lead-form').forEach(bindForm);
  }

  function show(cars) { allCars = cars || []; renderBanner(allCars); renderCars(); fillCarSelects(); }

  function init() {
    fillStatic();
    setupUi();
    setupVideos();
    setupReveal();
    var qTheme = new URLSearchParams(location.search).get('theme');
    if (qTheme) applyTheme(qTheme);
    if (!live) { show(SAMPLE_CARS); return; }
    sb('site_public?select=*').then(function (r) {
      var row = r && r[0];
      if (row && qTheme) row.theme = qTheme;
      applySite(row);
    }).catch(function () {});
    sb('cars?select=*&visible=eq.true&order=sort.asc,created_at.desc').then(show).catch(function () {
      $('#carGrid').innerHTML = '<p class="empty">차량 정보를 불러오지 못했습니다. 상담으로 문의해 주세요.</p>';
      renderBanner([]);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
