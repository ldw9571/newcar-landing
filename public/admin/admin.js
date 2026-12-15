// 관리자 페이지 — 차량 / 상담 / 문자 설정 / 사이트 디자인
const cfg = window.SITE_CONFIG || {};
const live = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = (n) => Number(n || 0).toLocaleString('ko-KR');
const fmtPhone = (p) => String(p || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
const HOUR = 3600e3;
// 아이디 로그인: '@'가 없으면 내부적으로 아이디@로그인도메인 이메일로 바꿈 (메일은 보내지 않음)
const LOGIN_DOMAIN = cfg.loginDomain || 'jungang.local';
const toLogin = (v) => { v = String(v || '').trim().toLowerCase(); return v.includes('@') ? v : v + '@' + LOGIN_DOMAIN; };
const showId = (e) => String(e || '').replace('@' + LOGIN_DOMAIN, '');
const kstDayStart = (ms = Date.now()) => { const k = ms + 9 * HOUR; return new Date(k - (k % (24 * HOUR)) - 9 * HOUR); };
const fmtTime = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * HOUR); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };

function toast(t) {
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = t;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}

/* ---------- 데이터 연결 (실제: Supabase / 미리보기: 메모리) ---------- */
let api;
if (live) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  api = {
    async session() { return (await sb.auth.getSession()).data.session; },
    async login(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async logout() { await sb.auth.signOut(); },
    async changePassword(pw) { must(await sb.auth.updateUser({ password: pw })); },
    async me(uid) { const r = must(await sb.from('admins').select('*').eq('user_id', uid).maybeSingle()); return r ? { role: r.role || 'dev', perms: r.perms || ['cars', 'leads'] } : null; },
    async team() { return must(await sb.from('admins').select('*').order('created_at')); },
    async assign(email, role, memo, perms) { must(await sb.rpc('admin_assign', { p_email: email, p_role: role, p_memo: memo || null, p_perms: perms })); },
    async setPerms(uid, perms) { must(await sb.rpc('admin_set_perms', { p_user: uid, p_perms: perms })); },
    async unassign(uid) { must(await sb.rpc('admin_remove', { p_user: uid })); },
    async cars() { return must(await sb.from('cars').select('*').order('sort').order('created_at', { ascending: false })); },
    async saveCar(row) {
      row.updated_at = new Date().toISOString();
      if (row.id) return must(await sb.from('cars').update(row).eq('id', row.id).select().single());
      delete row.id; return must(await sb.from('cars').insert(row).select().single());
    },
    async patchCar(id, patch) { must(await sb.from('cars').update(patch).eq('id', id)); },
    async deleteCar(id) { must(await sb.from('cars').delete().eq('id', id)); },
    async upload(file) {
      const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`;
      must(await sb.storage.from('car-images').upload(path, file, { contentType: file.type, upsert: false }));
      return sb.storage.from('car-images').getPublicUrl(path).data.publicUrl;
    },
    async leads(sinceIso) { return must(await sb.from('leads').select('*').gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(1000)); },
    async settings() { return must(await sb.from('settings').select('*').eq('id', 1).single()); },
    async saveSettings(patch) { must(await sb.from('settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1)); }
  };
} else {
  const now = Date.now();
  const mk = (h, name, phone, type, car, memo, sms) => ({ id: crypto.randomUUID(), created_at: new Date(now - h * HOUR).toISOString(), name, phone, customer_type: type, car_name: car, memo, sms_status: sms });
  const mem = {
    cars: [
      { id: 'd1', brand: 'KIA', name: '쏘렌토 하이브리드', trim: '1.6T 노블레스', category: '국산', monthly_price: 450000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '즉시출고', body_type: 'suv', featured: true, visible: true, sort: 10 },
      { id: 'd2', brand: 'TESLA', name: '모델Y', trim: 'RWD · 전기 · 5인승', category: '전기', monthly_price: 500000, term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '특판', body_type: 'suv', featured: true, visible: true, sort: 20 },
      { id: 'd3', brand: 'BMW', name: '520i M 스포츠', trim: '가솔린 · 2.0', category: '수입', monthly_price: 790000, term_text: '48개월', deposit_text: '선수금 20%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan', featured: false, visible: false, sort: 30 }
    ],
    leads: [
      mk(0.5, '김민수', '01012345678', '개인', 'KIA 쏘렌토 하이브리드', '출고 기간 궁금합니다', 'sent'),
      mk(3, '박지영', '01023456789', '개인사업자', 'TESLA 모델Y', '', 'sent'),
      mk(5, '이정훈', '01034567890', '법인', '상담 후 결정', '법인 차량 3대 견적', 'skipped_dup'),
      mk(30, '최수연', '01045678901', '개인', 'BMW 520i M 스포츠', '선수금 없이 가능한지', 'sent'),
      mk(40, 'asdf', '01000000001', '개인', '상담 후 결정', '', 'blocked_ip')
    ],
    settings: { theme: 'blue', video_main_id: 'WipGGQcNIBs', video_main_title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!', video_shorts_id: 't0Nz3regnoE', video_shorts_title: '차찾남 쇼츠', video_main_list: [{ id: 'WipGGQcNIBs', title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!' }], show_stats: false, stat_quotes: 0, stat_month: 0, stat_total: 0, sms_enabled: true, sms_recipients: ['01011112222'], sms_format: 'short', dedupe_hours: 24, ip_per_hour: 3, daily_cap: 30, alert_enabled: true, alert_recipients: ['01099990000'], alert_sent: {}, brand: '중앙센터', brand_partner: 'SK렌터카', dealer_badge: 'SK렌터카 정식 대리점', phone: '0000-0000', company_name: '', ceo: '', biz_no: '', address: '', hours: '평일 09:00~18:00' },
    team: [{ user_id: 'demo', email: 'demo@미리보기', role: 'dev', perms: [], memo: '개발자', created_at: new Date(now - 72 * HOUR).toISOString() }]
  };
  api = {
    async session() { return { user: { id: 'demo', email: 'demo@미리보기' } }; },
    async login() {}, async logout() { location.reload(); }, async changePassword() {},
    async me() { const q = new URLSearchParams(location.search); return q.get('role') === 'sales' ? { role: 'sales', perms: (q.get('perms') || 'cars,leads').split(',') } : { role: 'dev', perms: [] }; },
    async team() { return mem.team; },
    async assign(email, role, memo, perms) { const t = mem.team.find((x) => x.email === email); if (t) Object.assign(t, { role, perms, memo: memo || t.memo }); else mem.team.push({ user_id: crypto.randomUUID(), email, role, memo, perms, created_at: new Date().toISOString() }); },
    async setPerms(uid, perms) { Object.assign(mem.team.find((x) => x.user_id === uid), { perms }); },
    async unassign(uid) { mem.team = mem.team.filter((x) => x.user_id !== uid); },
    async cars() { return [...mem.cars].sort((a, b) => a.sort - b.sort); },
    async saveCar(row) { if (row.id) { Object.assign(mem.cars.find((c) => c.id === row.id), row); return row; } row.id = crypto.randomUUID(); mem.cars.push(row); return row; },
    async patchCar(id, patch) { Object.assign(mem.cars.find((c) => c.id === id), patch); },
    async deleteCar(id) { mem.cars = mem.cars.filter((c) => c.id !== id); },
    async upload(file) { return URL.createObjectURL(file); },
    async leads(since) { return mem.leads.filter((l) => l.created_at >= since); },
    async settings() { return { ...mem.settings }; },
    async saveSettings(p) { Object.assign(mem.settings, p); }
  };
}

/* ---------- 화면 전환 / 로그인 ---------- */
const state = { role: null, perms: [], cars: [], leads: [], settings: null, range: 'all', editing: null, pickedTheme: null, pendingImage: null };

const VIEWS = ['cars', 'leads', 'sms', 'theme', 'info', 'team'];
const VIEW_PERM = { cars: 'cars', leads: 'leads', sms: 'sms', theme: 'design', info: 'info', team: '_dev' };
const PERM_NAME = { cars: '차량 관리', leads: '상담 목록', sms: '문자 설정', design: '사이트 디자인', info: '사이트 정보' };
const ROLE_NAME = { dev: '개발자', sales: '판매관리자' };
const can = (view) => state.role === 'dev' || state.perms.includes(VIEW_PERM[view]);
function show(view) {
  if (!can(view)) view = VIEWS.find(can);
  if (!view) return;
  $$('[data-section]').forEach((s) => s.classList.toggle('hidden', s.dataset.section !== view));
  $$('.side [data-view]').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  history.replaceState(null, '', '#' + view);
  ({ cars: loadCars, leads: loadLeads, sms: loadSms, theme: loadTheme, info: loadInfo, team: loadTeam })[view]?.().catch((e) => toast('불러오기 실패: ' + e.message));
}

async function boot() {
  $$('[data-brand]').forEach((el) => { if (cfg.brand) el.textContent = cfg.brand; });
  if (!live) $('#demoNote').classList.remove('hidden');
  const s = await api.session();
  if (!s) { $('#loginView').classList.remove('hidden'); return; }
  const me = await api.me(s.user.id);
  if (me) { state.role = me.role; state.perms = me.perms; }
  if (!me || !VIEWS.some(can)) {
    $('#loginView').classList.remove('hidden');
    $('#loginMsg').textContent = '관리자로 등록되지 않은 계정입니다. (README의 "관리자 등록" 참고)';
    await api.logout(); return;
  }
  $('#who').textContent = showId(s.user.email);
  $$('[data-login-domain]').forEach((el) => { el.textContent = LOGIN_DOMAIN; });
  $('#roleName').textContent = ROLE_NAME[state.role] || '';
  $$('.side [data-view]').forEach((el) => { if (!can(el.dataset.view)) el.remove(); });
  $('#loginView').classList.add('hidden'); $('#appView').classList.remove('hidden');
  const start = (location.hash || '#cars').slice(1);
  show(VIEWS.includes(start) && can(start) ? start : VIEWS.find(can));
  refreshTodayCount();
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target); const btn = $('button', e.target);
  btn.disabled = true; $('#loginMsg').textContent = '확인 중…';
  try { await api.login(toLogin(f.get('email')), f.get('password')); location.reload(); }
  catch (err) { $('#loginMsg').textContent = '로그인 실패: 이메일이나 비밀번호를 확인해 주세요.'; }
  finally { btn.disabled = false; }
});
const pwDlg = $('#pwDlg'), pwForm = $('#pwForm');
$('#pwBtn').addEventListener('click', () => { pwForm.reset(); $('#pwMsg').textContent = ''; pwDlg.showModal(); });
$('#pwCancel').addEventListener('click', () => pwDlg.close());
pwForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = pwForm.elements.pw.value, pw2 = pwForm.elements.pw2.value;
  if (pw !== pw2) { $('#pwMsg').textContent = '두 비밀번호가 달라요'; return; }
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) { $('#pwMsg').textContent = '8자 이상, 영문과 숫자를 섞어 주세요'; return; }
  $('#pwMsg').textContent = '바꾸는 중…';
  try { await api.changePassword(pw); pwDlg.close(); toast('비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 쓰세요'); }
  catch (err) { $('#pwMsg').textContent = '실패: ' + (/same|different/i.test(err.message) ? '지금 비밀번호와 같아요' : err.message); }
});
$('#logout').addEventListener('click', async () => { await api.logout(); location.reload(); });
$('#openSite').addEventListener('click', () => window.open('/', '_blank', 'noopener'));
$$('.side [data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

/* ---------- 차량 관리 ---------- */
async function loadCars() {
  state.cars = await api.cars();
  const rows = $('#carRows');
  if (!state.cars.length) { rows.innerHTML = '<tr><td colspan="8" class="muted" style="padding:40px;text-align:center">등록된 차량이 없습니다. 오른쪽 위 [＋ 차량 등록]을 눌러 주세요.</td></tr>'; return; }
  rows.innerHTML = state.cars.map((c, i) => `
    <tr class="${c.visible ? '' : 'off'}">
      <td style="white-space:nowrap"><button class="btn btn-sm" type="button" data-up="${i}" aria-label="위로" ${i === 0 ? 'disabled' : ''}>↑</button> <button class="btn btn-sm" type="button" data-down="${i}" aria-label="아래로" ${i === state.cars.length - 1 ? 'disabled' : ''}>↓</button></td>
      <td>${c.image_url ? `<img class="thumb" src="${esc(c.image_url)}" alt="">` : '<span class="thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:#8A94A3">사진 없음</span>'}</td>
      <td><b style="white-space:nowrap">${esc(c.brand)} ${esc(c.name)}</b>${c.featured ? ' <span class="pill p-gray">메인 배너</span>' : ''}<br><small class="muted">${esc([c.deposit_text, c.term_text, c.mileage_text].filter(Boolean).join(' · '))}</small></td>
      <td>${esc(c.category)}</td>
      <td class="price">월 ${won(c.monthly_price)}원</td>
      <td>${c.badge ? `<span class="pill p-skip">${esc(c.badge)}</span>` : '-'}</td>
      <td><button class="sw" type="button" role="switch" aria-checked="${c.visible}" aria-label="${esc(c.name)} 홈페이지 노출" data-vis="${esc(c.id)}"></button></td>
      <td><div style="display:flex;flex-direction:column;gap:6px"><button class="btn btn-sm" type="button" data-edit="${esc(c.id)}">수정</button> <button class="btn btn-sm btn-danger" type="button" data-del="${esc(c.id)}">삭제</button></div></td>
    </tr>`).join('');
}

$('#carRows').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  try {
    if (t.dataset.vis) { const c = state.cars.find((x) => x.id === t.dataset.vis); await api.patchCar(c.id, { visible: !c.visible }); toast(c.visible ? '홈페이지에서 숨겼습니다' : '홈페이지에 노출합니다'); }
    else if (t.dataset.edit) { return openEditor(state.cars.find((x) => x.id === t.dataset.edit)); }
    else if (t.dataset.del) { const c = state.cars.find((x) => x.id === t.dataset.del); if (!confirm(`${c.name}을(를) 삭제할까요? 판매만 잠시 멈추려면 '노출'을 끄세요.`)) return; await api.deleteCar(c.id); toast('삭제했습니다'); }
    else if (t.dataset.up || t.dataset.down) {
      const i = Number(t.dataset.up ?? t.dataset.down); const j = t.dataset.up ? i - 1 : i + 1;
      const list = [...state.cars]; [list[i], list[j]] = [list[j], list[i]];
      await Promise.all(list.map((c, k) => (c.sort !== (k + 1) * 10 ? api.patchCar(c.id, { sort: (k + 1) * 10 }) : null)));
    }
    await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
});

const carForm = $('#carForm');
function openEditor(c) {
  state.editing = c || null; state.pendingImage = null;
  carForm.reset(); carForm.classList.remove('hidden');
  $('#carFormTitle').textContent = c ? `차량 수정 · ${c.name}` : '차량 등록';
  const v = c || { category: '국산', term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 2만km', badge: '특판', body_type: 'suv', visible: true };
  for (const k of ['brand', 'name', 'trim', 'category', 'monthly_price', 'term_text', 'deposit_text', 'mileage_text', 'badge', 'body_type']) if (carForm.elements[k]) carForm.elements[k].value = v[k] ?? '';
  carForm.elements.featured.checked = !!v.featured; carForm.elements.visible.checked = v.visible !== false;
  showPreview(v.image_url || '', /\.png($|\?)/i.test(v.image_url || '')); resetCut();
  carForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); carForm.elements.name.focus();
}
$('#newCar').addEventListener('click', () => openEditor(null));
$('#cancelCar').addEventListener('click', () => carForm.classList.add('hidden'));

// 사진은 올리기 전에 가로 1600px로 줄여서 용량을 아낌
async function shrink(file) {
  if (!/^image\//.test(file.type)) throw new Error('사진 파일만 올릴 수 있어요');
  if (file.size > 15 * 1024 * 1024) throw new Error('사진이 너무 큽니다 (15MB 이하)');
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / bmp.width);
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((r) => cv.toBlob(r, type, 0.86));
    return new File([blob], 'car.' + (type === 'image/png' ? 'png' : 'jpg'), { type });
  } catch { return file; }
}
const preview = $('#carImgPreview'), cutBtn = $('#carCut'), undoBtn = $('#carCutUndo'), cutStatus = $('#cutStatus');
function showPreview(src, isCut) { preview.src = src; preview.classList.toggle('hidden', !src); preview.classList.toggle('cut', !!isCut); }
function resetCut() {
  state.beforeCut = null; state.rawCut = null; undoBtn.classList.add('hidden');
  cutBtn.disabled = !(state.pendingImage || state.editing?.image_url);
  cutStatus.textContent = cutBtn.disabled ? '사진을 고르면 누를 수 있어요' : '배경이 있는 사진이면 눌러 보세요';
}
$('#carImg').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { state.pendingImage = await shrink(f); showPreview(URL.createObjectURL(state.pendingImage), f.type === 'image/png'); resetCut(); }
  catch (err) { toast(err.message); e.target.value = ''; }
});

/* ---------- 배경 지우기 (누끼) : 관리자 브라우저 안에서 처리 ---------- */
let bgLib = null;
const cutOpts = $('#cutOpts');
const CUT_KEY = 'admin-cut-opts';
try { const o = JSON.parse(localStorage.getItem(CUT_KEY) || '{}'); for (const k of ['hq', 'edge', 'shadow']) if (k in o) cutOpts.elements[k][k === 'hq' ? 'checked' : 'value'] = o[k]; } catch {}
const readOpts = () => ({ hq: cutOpts.elements.hq.checked, edge: cutOpts.elements.edge.value, shadow: cutOpts.elements.shadow.value });
function saveOpts() { try { localStorage.setItem(CUT_KEY, JSON.stringify(readOpts())); } catch {} }

// AI로 배경만 지운 원본 결과 (같은 사진·같은 화질이면 다시 계산하지 않음)
async function removeBg(src, hq) {
  if (state.rawCut && state.rawCut.src === src && state.rawCut.hq === hq) return state.rawCut.blob;
  bgLib ||= await import('/admin/vendor/bg-removal.js');
  const blob = await bgLib.removeBackground(src, {
    model: cfg.bgModel || (hq ? 'isnet' : 'isnet_fp16'),
    ...(cfg.bgPublicPath ? { publicPath: cfg.bgPublicPath } : {}),
    output: { format: 'image/png', quality: 1 },
    progress: (key, cur, total) => {
      if (/fetch/.test(key) && total) cutStatus.textContent = `처음 한 번만 AI 모델을 받는 중… ${Math.round((cur / total) * 100)}%`;
      else if (/compute/.test(key)) cutStatus.textContent = '배경을 지우는 중…';
    },
  });
  state.rawCut = { src, hq, blob };
  return blob;
}

// 테두리 다듬기: 투명도(알파)만 살짝 흐리게 한 뒤 바깥 번짐은 잘라 내서 계단 현상과 배경 테두리를 줄임
function refineEdges(img, W, H, level) {
  const r = level === 'strong' ? 2 : 1, cut = level === 'strong' ? 0.22 : 0.14;
  const a = new Float32Array(W * H), t = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = img[i * 4 + 3] / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // 가로
    let s = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += a[y * W + xx]; n++; } } t[y * W + x] = s / n;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // 세로
    let s = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += t[yy * W + x]; n++; } }
    const v = Math.min(1, Math.max(0, (s / n - cut) / (1 - cut * 2)));
    img[(y * W + x) * 4 + 3] = Math.round(Math.min(v, a[y * W + x] > 0.98 ? 1 : v) * 255);
  }
}

const SHADOW = { none: 0, light: 0.55, normal: 1, dark: 1.6 };
// 차만 남기고 여백 정리 + 테두리 다듬기 + 아래 잘린 부분은 부드럽게 + 바닥 그림자
async function polishCutout(blob, opts) {
  const bmp = await createImageBitmap(blob);
  const W = bmp.width, H = bmp.height;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
  const id = cx.getImageData(0, 0, W, H);
  if (opts.edge !== 'off') { refineEdges(id.data, W, H, opts.edge); cx.putImageData(id, 0, 0); }
  const data = id.data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('차를 찾지 못했어요. 차가 크게 나온 사진으로 해 보세요');
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const car = document.createElement('canvas'); car.width = w; car.height = h;
  const cc = car.getContext('2d'); cc.drawImage(cv, x0, y0, w, h, 0, 0, w, h);
  if (y1 >= H - 3) { // 원본에서 아래가 잘려 있으면 끝을 서서히 사라지게
    const g = cc.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#000'); g.addColorStop(0.93, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    cc.globalCompositeOperation = 'destination-in'; cc.fillStyle = g; cc.fillRect(0, 0, w, h); cc.globalCompositeOperation = 'source-over';
  }
  const pad = Math.round(w * 0.06), OW = w + pad * 2, OH = Math.round(h * 1.1);
  const scale = Math.min(1, 1600 / OW);
  const out = document.createElement('canvas'); out.width = Math.round(OW * scale); out.height = Math.round(OH * scale);
  const oc = out.getContext('2d'); oc.scale(scale, scale);
  const k = SHADOW[opts.shadow] ?? 1;
  if (k > 0) { // 바닥 그림자 (타원형으로 퍼지는 그림자)
    oc.save(); oc.translate(pad + w / 2, h * 0.95); oc.scale(1, 0.16);
    const sg = oc.createRadialGradient(0, 0, 0, 0, 0, w * 0.5);
    sg.addColorStop(0, `rgba(10,20,40,${Math.min(0.9, 0.42 * k).toFixed(2)})`); sg.addColorStop(0.6, `rgba(10,20,40,${Math.min(0.5, 0.18 * k).toFixed(2)})`); sg.addColorStop(1, 'rgba(10,20,40,0)');
    oc.fillStyle = sg; oc.beginPath(); oc.arc(0, 0, w * 0.5, 0, Math.PI * 2); oc.fill(); oc.restore();
  }
  oc.drawImage(car, pad, 0);
  const png = await new Promise((r) => out.toBlob(r, 'image/png'));
  return new File([png], 'car.png', { type: 'image/png' });
}

async function runCut(onlyPolish) {
  const original = state.beforeCut ? state.beforeCut.image : state.pendingImage;
  const src = original || state.editing?.image_url; if (!src) return;
  const opts = readOpts(); saveOpts();
  cutBtn.disabled = true; cutOpts.classList.add('busy');
  if (!state.beforeCut) state.beforeCut = { image: state.pendingImage, src: preview.src };
  cutStatus.textContent = onlyPolish ? '다시 다듬는 중…' : `준비 중… (처음엔 ${opts.hq ? '2~3분' : '1분'} 정도 걸릴 수 있어요)`;
  try {
    const file = await polishCutout(await removeBg(src, opts.hq), opts);
    state.pendingImage = file; showPreview(URL.createObjectURL(file), true);
    undoBtn.classList.remove('hidden');
    cutStatus.textContent = '완료! 옵션을 바꾸면 바로 다시 적용돼요. 마음에 들면 저장하기';
  } catch (err) {
    console.error(err); cutStatus.textContent = '배경 지우기 실패: ' + (err.message || '다시 시도해 주세요');
    if (!state.rawCut) { state.beforeCut = null; }
  } finally { cutBtn.disabled = false; cutOpts.classList.remove('busy'); }
}
cutBtn.addEventListener('click', () => runCut(false));
// 테두리·그림자는 바로 다시 적용, 고화질은 AI를 다시 돌려야 해서 버튼을 눌러야 함
cutOpts.elements.edge.addEventListener('change', () => { saveOpts(); if (state.rawCut && state.beforeCut) runCut(true); });
cutOpts.elements.shadow.addEventListener('change', () => { saveOpts(); if (state.rawCut && state.beforeCut) runCut(true); });
cutOpts.elements.hq.addEventListener('change', () => { saveOpts(); if (state.beforeCut) cutStatus.textContent = '고화질을 바꿨어요. 배경 지우기를 다시 눌러 주세요'; });
undoBtn.addEventListener('click', () => {
  if (!state.beforeCut) return;
  state.pendingImage = state.beforeCut.image; showPreview(state.beforeCut.src, false);
  resetCut();
});

carForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = carForm.elements;
  const price = Number(String(f.monthly_price.value).replace(/[^0-9]/g, ''));
  if (!f.name.value.trim()) return toast('차량명을 입력해 주세요');
  if (!price) return toast('월 납입금을 숫자로 입력해 주세요');
  const bannerCount = state.cars.filter((c) => c.featured && c.id !== state.editing?.id).length;
  if (f.featured.checked && bannerCount >= 5) return toast('메인 배너는 최대 5대까지예요. 다른 차량의 배너를 먼저 빼 주세요');
  const btn = $('button[type="submit"]', carForm); btn.disabled = true;
  try {
    const row = {
      id: state.editing?.id, brand: f.brand.value.trim(), name: f.name.value.trim(), trim: f.trim.value.trim(), category: f.category.value,
      monthly_price: price, term_text: f.term_text.value.trim(), deposit_text: f.deposit_text.value.trim(), mileage_text: f.mileage_text.value.trim(),
      badge: f.badge.value.trim(), body_type: f.body_type.value, featured: f.featured.checked, visible: f.visible.checked,
      sort: state.editing?.sort ?? ((state.cars.at(-1)?.sort || 0) + 10), image_url: state.editing?.image_url ?? null
    };
    if (state.pendingImage) row.image_url = await api.upload(state.pendingImage);
    const saved = await api.saveCar(row);
    carForm.classList.add('hidden'); toast('저장했습니다. 홈페이지에 바로 반영돼요'); await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
  finally { btn.disabled = false; }
});

/* ---------- 상담 목록 ---------- */
const SMS_LABEL = { sent: ['발송됨', 'p-ok'], skipped_dup: ['생략 (같은 번호 중복)', 'p-skip'], skipped_cap: ['생략 (하루 상한)', 'p-skip'], blocked_ip: ['차단 (같은 IP 과다)', 'p-bad'], disabled: ['알림 꺼짐', 'p-gray'], failed: ['발송 실패', 'p-bad'], pending: ['처리 중', 'p-gray'] };
function rangeStart(r) {
  const d0 = kstDayStart();
  if (r === 'today') return d0;
  if (r === 'week') return new Date(d0.getTime() - 6 * 24 * HOUR);
  if (r === 'month') { const k = new Date(Date.now() + 9 * HOUR); return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1) - 9 * HOUR); }
  return new Date(Date.now() - 180 * 24 * HOUR);
}
async function loadLeads() {
  state.leads = await api.leads(rangeStart('all').toISOString());
  const t0 = kstDayStart().toISOString(), w0 = rangeStart('week').toISOString(), m0 = rangeStart('month').toISOString();
  const real = state.leads.filter((l) => l.sms_status !== 'blocked_ip');
  const n = (since) => real.filter((l) => l.created_at >= since).length;
  const blocked = state.leads.filter((l) => l.created_at >= t0 && ['blocked_ip', 'skipped_dup'].includes(l.sms_status)).length;
  $('#kpis').innerHTML = [['오늘 신청', n(t0)], ['최근 7일', n(w0)], ['이번 달', n(m0)], ['오늘 막힌 신청 (중복·과다)', blocked]].map(([k, v]) => `<div class="kpi"><small>${k}</small><b>${v}건</b></div>`).join('');
  renderLeads();
}
function renderLeads() {
  const since = rangeStart(state.range).toISOString();
  const list = state.leads.filter((l) => l.created_at >= since);
  $('#leadRows').innerHTML = list.length ? list.map((l) => {
    const [lab, cls] = SMS_LABEL[l.sms_status] || [l.sms_status, 'p-gray'];
    return `<tr><td style="white-space:nowrap">${fmtTime(l.created_at)}</td><td><b>${esc(l.name)}</b></td>
      <td style="white-space:nowrap"><a href="tel:${esc(l.phone)}" style="font-weight:700">${esc(fmtPhone(l.phone))}</a></td>
      <td>${esc(l.customer_type)}</td><td>${esc(l.car_name)}</td><td class="muted">${esc(l.memo) || '-'}</td>
      <td><span class="pill ${cls}" ${l.sms_error ? `title="${esc(l.sms_error)}"` : ''}>${lab}</span></td></tr>`;
  }).join('') : '<tr><td colspan="7" class="muted" style="padding:40px;text-align:center">이 기간에 들어온 신청이 없습니다.</td></tr>';
}
$('#leadFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-range]'); if (!b) return;
  state.range = b.dataset.range; $$('#leadFilters button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); renderLeads();
});
$('#csv').addEventListener('click', () => {
  const since = rangeStart(state.range).toISOString();
  const rows = [['신청시각', '이름', '연락처', '구분', '희망차종', '문의내용', '문자']].concat(
    state.leads.filter((l) => l.created_at >= since).map((l) => [fmtTime(l.created_at), l.name, fmtPhone(l.phone), l.customer_type, l.car_name, l.memo, (SMS_LABEL[l.sms_status] || [l.sms_status])[0]]));
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `상담목록_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
});
async function refreshTodayCount() {
  try {
    const list = await api.leads(kstDayStart().toISOString());
    const n = list.filter((l) => l.sms_status !== 'blocked_ip').length;
    const el = $('#todayCnt'); el.textContent = n; el.classList.toggle('hidden', !n);
  } catch {}
}

/* ---------- 문자 설정 ---------- */
const smsForm = $('#smsForm');
function rcptRow(v = '') {
  const d = document.createElement('div'); d.className = 'rcpt';
  d.innerHTML = `<input type="tel" inputmode="numeric" placeholder="010-0000-0000" value="${esc(fmtPhone(v))}" aria-label="받는 번호"><button class="btn btn-sm btn-danger" type="button" aria-label="이 번호 삭제">삭제</button>`;
  $('button', d).addEventListener('click', () => d.remove());
  $('#rcpts').appendChild(d);
}
async function loadSms() {
  const s = state.settings = await api.settings();
  $('#smsOn').setAttribute('aria-checked', String(!!s.sms_enabled));
  $('#rcpts').innerHTML = ''; (s.sms_recipients?.length ? s.sms_recipients : ['']).forEach(rcptRow);
  smsForm.elements.dedupe_hours.value = s.dedupe_hours; smsForm.elements.ip_per_hour.value = s.ip_per_hour; smsForm.elements.daily_cap.value = s.daily_cap;
  $$('input[name="sms_format"]', smsForm).forEach((r) => (r.checked = r.value === s.sms_format));
  $('#alertOn').setAttribute('aria-checked', String(s.alert_enabled !== false));
  smsForm.elements.alert_recipients.value = (s.alert_recipients || []).map(fmtPhone).join(', ');
  const kDay = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10), sentA = s.alert_sent || {};
  const AN = { blocked_ip: 'IP 차단', skipped_cap: '하루 상한', sms_failed: '발송 실패' };
  const hit = Object.keys(AN).filter((k) => sentA[k] === kDay).map((k) => AN[k]);
  $('#alertToday').textContent = 'alert_enabled' in s ? (hit.length ? `오늘 보낸 알림: ${hit.join(', ')}` : '오늘 보낸 알림 없음') : '이 기능을 쓰려면 Supabase에서 supabase/008_abuse_alert.sql을 실행해 주세요';
  const today = await api.leads(kstDayStart().toISOString());
  const sent = today.filter((l) => l.sms_status === 'sent').length;
  $('#stSent').textContent = sent + '건';
  $('#stSkip').textContent = today.filter((l) => ['skipped_dup', 'skipped_cap', 'blocked_ip'].includes(l.sms_status)).length + '건';
  $('#stFail').textContent = today.filter((l) => l.sms_status === 'failed').length + '건';
  $('#stBar').style.width = Math.min(100, s.daily_cap ? (sent / s.daily_cap) * 100 : 100) + '%';
  $('#stCap').textContent = `하루 상한 ${s.daily_cap}건 중 ${sent}건 사용`;
}
$('#alertOn').addEventListener('click', (e) => e.currentTarget.setAttribute('aria-checked', String(e.currentTarget.getAttribute('aria-checked') !== 'true')));
$('#smsOn').addEventListener('click', (e) => e.currentTarget.setAttribute('aria-checked', String(e.currentTarget.getAttribute('aria-checked') !== 'true')));
$('#addRcpt').addEventListener('click', () => rcptRow());
smsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nums = $$('#rcpts input').map((i) => i.value.replace(/[^0-9]/g, '')).filter(Boolean);
  const bad = nums.find((n) => !/^0\d{8,10}$/.test(n));
  if (bad) return toast(`번호를 확인해 주세요: ${bad}`);
  const int = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(smsForm.elements[n].value) || 0)));
  const patch = {
    sms_enabled: $('#smsOn').getAttribute('aria-checked') === 'true', sms_recipients: [...new Set(nums)],
    sms_format: $('input[name="sms_format"]:checked', smsForm)?.value || 'short',
    dedupe_hours: int('dedupe_hours', 0, 720), ip_per_hour: int('ip_per_hour', 1, 100), daily_cap: int('daily_cap', 0, 1000)
  };
  if ('alert_enabled' in (state.settings || {})) {
    const al = smsForm.elements.alert_recipients.value.split(/[,\s]+/).map((x) => x.replace(/[^0-9]/g, '')).filter(Boolean);
    const badA = al.find((n) => !/^0\d{8,10}$/.test(n));
    if (badA) return toast(`알림 번호를 확인해 주세요: ${badA}`);
    patch.alert_enabled = $('#alertOn').getAttribute('aria-checked') === 'true'; patch.alert_recipients = [...new Set(al)];
  }
  if (patch.sms_enabled && !patch.sms_recipients.length) toast('받는 번호가 없으면 문자가 가지 않아요');
  try { await api.saveSettings(patch); toast('설정을 저장했습니다'); await loadSms(); } catch (err) { toast('저장 실패: ' + err.message); }
});

/* ---------- 사이트 디자인 ---------- */
const THEME_NAME = { blue: '블루', ice: '아이스 라이트', charcoal: '차콜', mono: '모노', midnight: '다크' };
const normTheme = (t) => ({ dark: 'midnight', bright: 'blue' }[t] || t);
function paintTheme() {
  const applied = normTheme(state.settings.theme), picked = state.pickedTheme;
  $$('[data-theme-opt]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeOpt === picked)));
  $('#themeNow').textContent = THEME_NAME[applied] || applied;
  $('#themeStatus').textContent = picked === applied ? `${THEME_NAME[applied]} 테마가 적용되어 있습니다.` : `${THEME_NAME[picked]} 테마를 골랐습니다. 저장하면 고객 화면에 적용돼요.`;
  $('#themePreview').href = '/?theme=' + picked;
}
async function loadTheme() {
  state.settings = await api.settings();
  state.pickedTheme = THEME_NAME[normTheme(state.settings.theme)] ? normTheme(state.settings.theme) : 'blue';
  paintTheme();
  const f = $('#statsForm').elements;
  f.show_stats.checked = !!state.settings.show_stats;
  f.stat_quotes.value = state.settings.stat_quotes ?? 0; f.stat_month.value = state.settings.stat_month ?? 0; f.stat_total.value = state.settings.stat_total ?? 0;
  fillVideos();
}
$$('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => { state.pickedTheme = b.dataset.themeOpt; paintTheme(); }));
const dbHint = (err) => /video_main_list/i.test(err.message) ? ' — Supabase에서 supabase/004_video_slides.sql을 먼저 실행해 주세요' : /video_/i.test(err.message) ? ' — Supabase에서 supabase/003_videos.sql을 먼저 실행해 주세요' : /check constraint|column .* does not exist|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/005_theme5.sql을 먼저 실행해 주세요 (예전 설치면 002도)' : '';
$('#themeSave').addEventListener('click', async () => {
  try { await api.saveSettings({ theme: state.pickedTheme }); state.settings.theme = state.pickedTheme; paintTheme(); toast('적용했습니다. 고객 화면이 바로 바뀝니다'); }
  catch (err) { toast('저장 실패: ' + err.message + dbHint(err)); }
});
$('#statsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.elements; const n = (k) => Math.max(0, Math.round(Number(f[k].value) || 0));
  const patch = { show_stats: f.show_stats.checked, stat_quotes: n('stat_quotes'), stat_month: n('stat_month'), stat_total: n('stat_total') };
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); toast(patch.show_stats ? '저장했습니다. 홈페이지 맨 위에 보여요' : '저장했습니다 (홈페이지에는 숨김)'); }
  catch (err) { toast('저장 실패: ' + err.message + dbHint(err)); }
});

/* ---------- 방송 영상 ---------- */
// 유튜브 주소에서 영상 ID(11자) 꺼내기: watch?v= / youtu.be / shorts / live / embed / ID만
function ytId(input) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
const vf = $('#videoForm');
const vList = $('#vMainList');
const MAX_VIDEOS = 5;
function thumb(img, id) { img.classList.toggle('hidden', !id); if (id) img.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; }
function mainList(s) {
  if (Array.isArray(s.video_main_list) && s.video_main_list.length) return s.video_main_list;
  return s.video_main_id ? [{ id: s.video_main_id, title: s.video_main_title || '' }] : [];
}
function vRow(item = { id: '', title: '' }) {
  const row = document.createElement('div');
  row.className = 'vrow';
  row.innerHTML = `<img class="vthumb hidden" alt="미리보기">
    <div class="vin"><span class="vnum"></span>
      <input data-v="url" placeholder="유튜브 링크 https://youtu.be/..." autocomplete="off" value="${item.id ? `https://www.youtube.com/watch?v=${esc(item.id)}` : ''}">
      <input data-v="title" maxlength="60" placeholder="영상 제목" value="${esc(item.title || '')}"></div>
    <div class="vact"><button class="btn" type="button" data-vm="up" aria-label="위로">↑</button><button class="btn" type="button" data-vm="down" aria-label="아래로">↓</button><button class="btn" type="button" data-vm="del" aria-label="삭제">✕</button></div>`;
  thumb($('img', row), item.id);
  $('[data-v=url]', row).addEventListener('input', (e) => thumb($('img', row), ytId(e.target.value)));
  return row;
}
function vRenumber() {
  [...vList.children].forEach((r, i) => { $('.vnum', r).textContent = `${i + 1}번 영상${i === 0 ? ' (처음 보이는 영상)' : ''}`; });
  $('#vAdd').disabled = vList.children.length >= MAX_VIDEOS;
}
vList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vm]'); if (!b) return;
  const row = b.closest('.vrow'), act = b.dataset.vm;
  if (act === 'del') row.remove();
  if (act === 'up' && row.previousElementSibling) vList.insertBefore(row, row.previousElementSibling);
  if (act === 'down' && row.nextElementSibling) vList.insertBefore(row.nextElementSibling, row);
  vRenumber();
});
$('#vAdd').addEventListener('click', () => {
  if (vList.children.length >= MAX_VIDEOS) return toast('큰 영상은 최대 5개까지 넣을 수 있어요');
  vList.appendChild(vRow()); vRenumber(); $('[data-v=url]', vList.lastElementChild).focus();
});
function fillVideos() {
  const s = state.settings || {};
  vList.innerHTML = '';
  mainList(s).forEach((it) => vList.appendChild(vRow(it)));
  if (!vList.children.length) vList.appendChild(vRow());
  vRenumber();
  vf.elements.shorts_url.value = s.video_shorts_id ? `https://youtube.com/shorts/${s.video_shorts_id}` : '';
  vf.elements.shorts_title.value = s.video_shorts_title || '';
  thumb($('#vShortsThumb'), s.video_shorts_id);
}
vf.elements.shorts_url.addEventListener('input', (e) => thumb($('#vShortsThumb'), ytId(e.target.value)));
vf.addEventListener('submit', async (e) => {
  e.preventDefault();
  const list = [];
  for (const [i, row] of [...vList.children].entries()) {
    const id = ytId($('[data-v=url]', row).value);
    if (id === null) return toast(`${i + 1}번 영상 링크를 유튜브 주소로 넣어 주세요`);
    if (id) list.push({ id, title: $('[data-v=title]', row).value.trim().slice(0, 60) });
  }
  const shorts = ytId(vf.elements.shorts_url.value);
  if (shorts === null) return toast('쇼츠 링크를 유튜브 주소로 넣어 주세요');
  const patch = {
    video_main_list: list.slice(0, MAX_VIDEOS),
    video_main_id: list[0]?.id || '', video_main_title: list[0]?.title || '',
    video_shorts_id: shorts, video_shorts_title: vf.elements.shorts_title.value.trim().slice(0, 60),
  };
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); fillVideos(); toast(`영상을 바꿨습니다 (큰 영상 ${list.length}개). 홈페이지에 바로 반영돼요`); }
  catch (err) { toast('저장 실패: ' + err.message + dbHint(err)); }
});


/* ---------- 사이트 정보 (개발자) ---------- */
const infoForm = $('#infoForm');
const INFO_KEYS = ['brand_partner', 'brand', 'dealer_badge', 'phone', 'hours', 'company_name', 'ceo', 'biz_no', 'address'];
async function loadInfo() {
  const s = state.settings = await api.settings();
  INFO_KEYS.forEach((k) => { infoForm.elements[k].value = s[k] ?? ''; });
}
infoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = {}; INFO_KEYS.forEach((k) => { patch[k] = infoForm.elements[k].value.trim(); });
  if (!patch.brand) return toast('로고 이름을 넣어 주세요');
  if (!/^[0-9-]{7,15}$/.test(patch.phone)) return toast('대표번호를 숫자와 -로 넣어 주세요 (예: 1588-0000)');
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); toast('저장했습니다. 홈페이지에 바로 반영돼요'); }
  catch (err) { toast('저장 실패: ' + err.message + (/column|schema cache|brand|company/i.test(err.message) ? ' — Supabase에서 supabase/006, 007 SQL을 먼저 실행해 주세요' : '')); }
});

/* ---------- 관리자 계정 (개발자) ---------- */
const teamForm = $('#teamForm');
const permBoxes = (perms, dis) => Object.entries(PERM_NAME).map(([k, n]) => `<label class="pchk"><input type="checkbox" value="${k}" ${perms.includes(k) ? 'checked' : ''} ${dis ? 'disabled' : ''}>${n}</label>`).join('');
async function loadTeam() {
  const rows = await api.team();
  $('#teamRows').innerHTML = rows.map((a) => {
    const dev = (a.role || 'dev') === 'dev';
    return `<tr data-uid="${esc(a.user_id)}">
    <td>${esc(showId(a.email) || a.user_id)}<br><small class="muted">${esc(a.memo || '')}</small></td>
    <td><span class="pill ${dev ? 'p-ok' : 'p-gray'}">${ROLE_NAME[a.role || 'dev']}</span></td>
    <td><div class="perms">${dev ? '<span class="muted" style="font-size:13px">모든 메뉴 + 관리자 계정</span>' : permBoxes(a.perms || ['cars', 'leads'])}</div></td>
    <td>${a.created_at ? fmtTime(a.created_at) : ''}</td>
    <td>${dev ? '' : `<div style="display:flex;gap:6px"><button class="btn btn-sm" type="button" data-perms-save>권한 저장</button><button class="btn btn-sm btn-danger" type="button" data-unassign="${esc(a.user_id)}" data-email="${esc(showId(a.email))}">해제</button></div>`}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">등록된 관리자가 없어요</td></tr>';
}
$('#teamRows').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-perms-save]'); if (!b) return;
  const tr = b.closest('tr'); const perms = $$('.perms input:checked', tr).map((i) => i.value);
  try { await api.setPerms(tr.dataset.uid, perms); toast('권한을 저장했습니다. 그 계정이 다시 로그인하면 적용돼요'); await loadTeam(); }
  catch (err) { toast('저장 실패: ' + err.message + (/function|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/007_permissions.sql을 먼저 실행해 주세요' : '')); }
});
$('#newPerms').innerHTML = permBoxes(['cars', 'leads']);
teamForm.elements.role.addEventListener('change', (e) => { $$('#newPerms input').forEach((i) => { i.disabled = e.target.value === 'dev'; }); });
$('#teamRows').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-unassign]'); if (!b) return;
  if (!confirm(`${b.dataset.email || '이 계정'}의 관리자 권한을 해제할까요? (계정 자체는 Supabase에 남아요)`)) return;
  try { await api.unassign(b.dataset.unassign); toast('해제했습니다'); await loadTeam(); } catch (err) { toast('해제 실패: ' + err.message); }
});
teamForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = teamForm.elements;
  try {
    await api.assign(toLogin(f.email.value), f.role.value, f.memo.value.trim(), $$('#newPerms input:checked').map((i) => i.value));
    toast(`${f.email.value.trim()} 계정을 ${ROLE_NAME[f.role.value]}로 지정했습니다`); teamForm.reset(); $('#newPerms').innerHTML = permBoxes(['cars', 'leads']); await loadTeam();
  } catch (err) { toast('지정 실패: ' + err.message + (/function|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/006, 007 SQL을 먼저 실행해 주세요' : '')); }
});

boot().catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<p class="demo">관리자 화면을 여는 중 오류: ${esc(e.message)}</p>`); });
