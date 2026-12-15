/* 신차렌트 홈페이지 — 고객 화면 동작 */
(function () {
  'use strict';
  var cfg = window.SITE_CONFIG || {};
  var live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  var LEAD_URL = '/api/lead';
  var pageLoadedAt = Date.now();
  var allCars = [];

  var SAMPLE_CARS = [
    { id: 'demo-1', brand: 'KIA', name: '쏘렌토 하이브리드', trim: '1.6T 노블레스', category: '국산', monthly_price: 450000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '즉시출고', body_type: 'suv', featured: true },
    { id: 'demo-2', brand: 'TESLA', name: '모델Y', trim: 'RWD · 전기 · 5인승', category: '전기', monthly_price: 500000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '특판', body_type: 'suv', featured: true },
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

  /* 차량 그림 (사진이 없을 때) — 테마에 따라 블랙/화이트로 보임 */
  function carSvg(type, big) {
    var vb = big ? '0 0 860 290' : '0 20 860 290';
    var suv = '<rect class="rail" x="150" y="80" width="360" height="6" rx="3"/>' +
      '<path class="body" d="M78 232 L72 150 C72 120 84 98 110 94 L540 90 C566 90 584 98 600 112 L664 152 L748 164 C774 168 790 184 790 204 L790 226 C790 234 784 238 774 238 L90 238 C82 238 78 236 78 232 Z"/>' +
      '<path class="glass" d="M110 104 L250 104 L250 150 L96 150 C96 126 100 110 110 104 Z M264 104 L420 104 L420 150 L264 150 Z M434 104 L540 102 C556 102 568 108 580 118 L626 150 L434 150 Z"/>' +
      '<path class="hi" d="M92 160 L670 158"/><path class="ln" d="M258 158 L258 228 M428 158 L428 228"/>' +
      '<path class="lamp" d="M736 166 L786 178 L784 190 L740 184 Z"/><path fill="#B3261E" d="M74 152 L88 152 L90 180 L76 180 Z"/>';
    var sedan = '<path class="body" d="M72 226 C66 208 76 194 100 190 L252 170 C304 128 356 106 432 102 L540 102 C602 104 650 128 692 160 L748 172 C772 177 786 192 786 210 L786 224 C786 232 780 236 770 236 L84 236 C78 236 74 232 72 226 Z"/>' +
      '<path class="hi" d="M110 196 C300 182 560 180 760 190"/>' +
      '<path class="glass" d="M318 164 C350 134 384 120 436 118 L490 118 L490 166 Z M504 118 L540 118 C590 120 624 138 656 164 L504 166 Z"/>' +
      '<path class="ln" d="M496 118 L496 230 M330 170 L330 230"/>' +
      '<path class="lamp" d="M740 176 L780 186 L778 198 L744 194 Z"/><path fill="#B3261E" d="M74 200 L108 194 L108 204 L76 210 Z"/>';
    var wx = type === 'sedan' ? [222, 640] : [206, 640];
    var wheels = wx.map(function (x) {
      return '<circle cx="' + x + '" cy="236" r="54" fill="#0B0C0E"/><circle cx="' + x + '" cy="236" r="46" fill="#17181C"/>' +
        '<circle class="rim" cx="' + x + '" cy="236" r="30"/><circle cx="' + x + '" cy="236" r="20" fill="none" stroke="#4E535C" stroke-width="12" stroke-dasharray="7 6"/>' +
        '<circle cx="' + x + '" cy="236" r="7" fill="#2A2D33"/>';
    }).join('');
    return '<svg class="car-svg" viewBox="' + vb + '" aria-hidden="true" focusable="false"><ellipse class="floor" cx="430" cy="262" rx="400" ry="16"/>' +
      (type === 'sedan' ? sedan : suv) + wheels + '</svg>';
  }
  function carVisual(c, big) {
    if (c.image_url) return '<img src="' + esc(c.image_url) + '" alt="' + esc((c.brand ? c.brand + ' ' : '') + c.name) + '" loading="lazy" class="photo">';
    return carSvg(c.body_type, big);
  }

  /* Supabase 읽기 (공개 정보만) */
  function sb(path) {
    return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + path, {
      headers: { apikey: cfg.supabaseAnonKey }
    }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }

  function applyTheme(t) {
    if (t !== 'dark' && t !== 'bright') return;
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('site-theme', t); } catch (e) {}
  }

  function fillStatic() {
    $$('[data-brand]').forEach(function (el) { if (cfg.brand) el.textContent = cfg.brand; });
    $$('[data-brand-sub]').forEach(function (el) { if (cfg.brandSub) el.textContent = cfg.brandSub; });
    $$('[data-phone]').forEach(function (el) { if (cfg.phone) el.textContent = cfg.phone; });
    $$('[data-tel-link]').forEach(function (el) { el.setAttribute('href', 'tel:' + String(cfg.phone || '').replace(/[^0-9+]/g, '')); });
    var co = cfg.company || {};
    var l1 = $('[data-company-line1]'), l2 = $('[data-company-line2]');
    if (l1) l1.textContent = '상호 ' + (co.name || '') + ' · 대표 ' + (co.ceo || '') + ' · 사업자등록번호 ' + (co.bizNo || '');
    if (l2) l2.textContent = '주소 ' + (co.address || '') + ' · 대표번호 ' + (cfg.phone || '') + (co.hours ? ' · ' + co.hours : '');
  }

  /* 첫 화면 배너: 관리자가 "메인 배너"로 고른 차량(최대 5대)이 옆으로 넘어감 */
  var heroTimer = null;
  function renderHero(cars) {
    var box = $('#heroCar');
    if (!box) return;
    var list = cars.filter(function (x) { return x.featured; }).slice(0, 5);
    if (!list.length && cars[0]) list = [cars[0]];
    if (!list.length) { box.innerHTML = ''; return; }
    var many = list.length > 1;
    box.innerHTML =
      '<div class="hs" role="region" aria-roledescription="carousel" aria-label="메인 배너 차량">' +
        '<div class="hs-track">' + list.map(function (c, i) {
          return '<div class="hs-slide" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' / ' + list.length + '"' + (i ? ' aria-hidden="true"' : '') + '>' +
            '<div class="hs-car">' + carVisual(c, true) + '</div>' +
            '<div class="hero-cap"><div><p class="brand">' + esc(c.brand) + '</p><p class="nm">' + esc(c.name + (c.trim ? ' ' : '')) + '<span class="muted" style="font-size:14px;font-family:\'Noto Sans KR\'">' + esc(c.trim) + '</span></p>' +
            '<p class="pr">월 <strong>' + won(c.monthly_price) + '</strong>원~ · ' + esc(cond(c)) + '</p></div>' +
            '<button class="btn btn-outline" type="button" data-open="' + esc(c.id) + '" style="min-height:46px"' + (i ? ' tabindex="-1"' : '') + '>자세히 보기</button></div></div>';
        }).join('') + '</div>' +
        (many ? '<div class="hs-nav"><button class="hs-arrow" type="button" data-hs="prev" aria-label="이전 차량">&#8249;</button>' +
          '<div class="hs-dots">' + list.map(function (c, i) { return '<button type="button" class="hs-dot" data-hs-go="' + i + '" aria-label="' + esc(c.name) + ' 보기"' + (i ? '' : ' aria-current="true"') + '></button>'; }).join('') + '</div>' +
          '<button class="hs-arrow" type="button" data-hs="next" aria-label="다음 차량">&#8250;</button></div>' : '') +
      '</div>';
    if (heroTimer) clearInterval(heroTimer);
    if (!many) return;

    var root = $('.hs', box), track = $('.hs-track', root), idx = 0, paused = false;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function go(n) {
      idx = (n + list.length) % list.length;
      track.style.transform = 'translateX(' + (-idx * 100) + '%)';
      $$('.hs-slide', root).forEach(function (s, i) {
        if (i === idx) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
        var b = $('[data-open]', s); if (b) b.tabIndex = i === idx ? 0 : -1;
      });
      $$('.hs-dot', root).forEach(function (d, i) { if (i === idx) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    }
    root.addEventListener('click', function (e) {
      var a = e.target.closest('[data-hs]'), d = e.target.closest('[data-hs-go]');
      if (a) go(idx + (a.getAttribute('data-hs') === 'next' ? 1 : -1));
      if (d) go(Number(d.getAttribute('data-hs-go')));
    });
    root.addEventListener('mouseenter', function () { paused = true; });
    root.addEventListener('mouseleave', function () { paused = false; });
    root.addEventListener('focusin', function () { paused = true; });
    root.addEventListener('focusout', function () { paused = false; });
    var x0 = null;
    root.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; paused = true; }, { passive: true });
    root.addEventListener('touchend', function (e) {
      if (x0 !== null) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)); }
      x0 = null; paused = false;
    });
    if (!reduce) heroTimer = setInterval(function () { if (!paused && !document.hidden) go(idx + 1); }, 5000);
  }

  function renderCars(cat) {
    var grid = $('#carGrid');
    var list = cat && cat !== '전체' ? allCars.filter(function (c) { return c.category === cat; }) : allCars;
    if (!list.length) { grid.innerHTML = '<p class="empty">' + (allCars.length ? '이 분류에는 지금 특판 차량이 없습니다.' : '등록된 특판 차량이 없습니다. 상담으로 원하는 차를 문의하세요.') + '</p>'; return; }
    grid.innerHTML = list.map(function (c) {
      return '<article class="card"><div class="ph">' + carVisual(c) + (c.badge ? '<span class="badge">' + esc(c.badge) + '</span>' : '') + '</div>' +
        '<div class="bd"><p class="br">' + esc(c.brand) + '</p><h3>' + esc(c.name) + '</h3><p class="tr">' + esc(c.trim) + '</p>' +
        '<div class="price"><span class="m">월</span><span class="v">' + won(c.monthly_price) + '</span><span class="w">원~</span></div>' +
        '<p class="cd">' + esc(cond(c)) + '</p>' +
        '<button class="btn btn-outline" type="button" data-open="' + esc(c.id) + '">이 차로 상담받기</button></div></article>';
    }).join('');
  }

  function fillCarSelects() {
    $$('[data-car-select]').forEach(function (sel) {
      sel.innerHTML = '<option value="">상담 후 결정</option>' + allCars.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc((c.brand ? c.brand + ' ' : '') + c.name) + '</option>';
      }).join('');
    });
  }

  function openCar(id) {
    var c = allCars.filter(function (x) { return String(x.id) === String(id); })[0];
    var dlg = $('#carModal');
    if (!c || !dlg) return;
    $('#mPhoto').innerHTML = carVisual(c, true) + (c.badge ? '<span class="badge">' + esc(c.badge) + '</span>' : '');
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
    return c ? (c.brand ? c.brand + ' ' : '') + c.name : '상담 후 결정';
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
      if (agree && agree.type === 'checkbox' && !agree.checked) return fail('개인정보 수집·이용에 동의해 주세요.', agree);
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

  /* 유튜브: 썸네일을 먼저 보여주고 누르면 재생 (페이지가 빨라짐) */
  function setupVideos() {
    var v = cfg.videos || {};
    $$('[data-yt]').forEach(function (box) {
      var kind = box.getAttribute('data-yt');
      var id = v[kind];
      if (!id) { box.style.display = 'none'; return; }
      var title = kind === 'live' ? (v.liveTitle || '라이브 방송') : '쇼츠';
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', title + ' 영상 재생');
      b.style.backgroundImage = 'url(https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg)';
      b.innerHTML = '<span class="tag">' + (kind === 'live' ? 'LIVE' : 'SHORTS') + '</span><span class="play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"/></svg></span><span class="cap">' + esc(title) + '</span>';
      b.addEventListener('click', function () {
        box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0" title="' + esc(title) + '" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
      });
      box.appendChild(b);
    });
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
        renderCars(t.getAttribute('data-cat'));
      });
    });
    document.addEventListener('click', function (e) {
      var o = e.target.closest('[data-open]');
      if (o) { openCar(o.getAttribute('data-open')); return; }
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

  function init() {
    fillStatic();
    setupUi();
    setupVideos();
    setupReveal();
    var q = new URLSearchParams(location.search).get('theme');
    if (q) applyTheme(q);
    if (!live) {
      allCars = SAMPLE_CARS;
      renderHero(allCars); renderCars('전체'); fillCarSelects();
      return;
    }
    if (!q) sb('site_public?select=theme').then(function (r) { if (r && r[0]) applyTheme(r[0].theme); }).catch(function () {});
    sb('cars?select=*&visible=eq.true&order=sort.asc,created_at.desc').then(function (rows) {
      allCars = rows || [];
      renderHero(allCars); renderCars('전체'); fillCarSelects();
    }).catch(function () {
      $('#carGrid').innerHTML = '<p class="empty">차량 정보를 불러오지 못했습니다. 상담으로 문의해 주세요.</p>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
