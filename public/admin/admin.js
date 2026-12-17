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
    async resend(leadId) { must(await sb.rpc('sms_resend', { p_lead: leadId })); },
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
    async usedList() { return must(await sb.from('used_cars').select('*').order('sort').order('created_at', { ascending: false }).limit(2000)); },
    async usedSellers() { const r = await sb.from('used_car_sellers').select('encar_id,seller_id,seller_name').limit(5000); return r.error ? [] : r.data; },
    async saveUsed(row) {
      row.updated_at = new Date().toISOString();
      if (row.id) return must(await sb.from('used_cars').update(row).eq('id', row.id).select().single());
      delete row.id; return must(await sb.from('used_cars').insert(row).select().single());
    },
    async patchUsed(id, patch) { must(await sb.from('used_cars').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)); },
    async deleteUsed(id) { must(await sb.from('used_cars').delete().eq('id', id)); },
    async uploadUsed(file) {
      const path = `manual/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${file.type === 'image/png' ? 'png' : 'jpg'}`;
      must(await sb.storage.from('used-photos').upload(path, file, { contentType: file.type, upsert: false }));
      return sb.storage.from('used-photos').getPublicUrl(path).data.publicUrl;
    },
    async docUrls(paths) { const r = must(await sb.storage.from('quote-docs').createSignedUrls(paths, 600)); return r.map((x) => x.signedUrl); },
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
      { ...mk(1, '정하늘', '01056781234', '개인', 'KIA 쏘렌토 하이브리드', '', 'sent'), kind: 'self', detail: { term: '60개월', deposit: '선수금 10%', mileage: '연 2만km', monthly: 450000 } },
      { ...mk(2, '오세진', '01067891234', '개인사업자', '상담 후 결정', '다른 곳 견적이 비싼지', 'sent'), kind: 'verify', attachments: ['demo/a.jpg', 'demo/b.jpg'] },
      mk(3, '박지영', '01023456789', '개인사업자', 'TESLA 모델Y', '', 'sent'),
      mk(5, '이정훈', '01034567890', '법인', '상담 후 결정', '법인 차량 3대 견적', 'skipped_dup'),
      mk(30, '최수연', '01045678901', '개인', 'BMW 520i M 스포츠', '선수금 없이 가능한지', 'sent'),
      mk(40, 'asdf', '01000000001', '개인', '상담 후 결정', '', 'blocked_ip')
    ],
    settings: { theme: 'blue', video_main_id: 'WipGGQcNIBs', video_main_title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!', video_shorts_id: 't0Nz3regnoE', video_shorts_title: '차찾남 쇼츠', video_main_list: [{ id: 'WipGGQcNIBs', title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!' }], show_stats: false, stat_quotes: 0, stat_month: 0, stat_total: 0, sms_enabled: true, sms_recipients: ['01011112222'], sms_format: 'short', dedupe_hours: 24, ip_per_hour: 3, daily_cap: 30, alert_enabled: true, alert_recipients: ['01099990000'], alert_sent: {}, sms_balance: 2800, sms_low_balance: 3000, sms_worker_seen: new Date(now - 30e3).toISOString(), sms_balance_at: new Date(now - 3600e3).toISOString(), brand: '중앙센터', brand_partner: 'SK렌터카', dealer_badge: 'SK렌터카 정식 대리점', phone: '0000-0000', company_name: '', ceo: '', biz_no: '', address: '', hours: '평일 09:00~18:00', side_mode: 'dealer', side_tag: 'SK렌터카 정식 대리점', side_title: 'SK렌터카\n정식 대리점\n중앙센터', side_desc: 'SK렌터카와 정식 계약한 대리점이 견적부터 출고까지 직접 상담합니다.', side_points: 'SK렌터카 정식 계약 대리점\n이번 달 특판 조건 바로 안내\n계약부터 출고까지 1:1 전담', side_btn: '무료 견적 받기', tv_title: '상담 영상', privacy_name: '', privacy_phone: '', privacy_email: '' },
    used: [
      { id: 'u1', encar_id: '41234567', title: '현대 더 뉴 그랜저 2.5 캘리그래피', manufacturer: '현대', model: '그랜저', year_month: '202305', mileage: 18000, fuel: '가솔린', monthly_fee: 69, residual_month: 32, photos: [], status: 'sale', visible: true, encar_url: 'https://fem.encar.com/cars/detail/41234567', contents: '', created_at: new Date(now - 5 * HOUR).toISOString() },
      { id: 'u2', encar_id: '41234568', title: '기아 쏘렌토 하이브리드 시그니처', manufacturer: '기아', model: '쏘렌토', year_month: '202402', mileage: 9000, fuel: '하이브리드', monthly_fee: 85, residual_month: 44, photos: [], status: 'sold', sold_at: new Date(now - 20 * HOUR).toISOString(), visible: true, encar_url: '', contents: '', created_at: new Date(now - 50 * HOUR).toISOString() }
    ],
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
    async usedList() { return [...mem.used]; },
    async usedSellers() { return []; },
    async saveUsed(row) { if (row.id) { Object.assign(mem.used.find((u) => u.id === row.id), row); return row; } row.id = crypto.randomUUID(); row.created_at = new Date().toISOString(); mem.used.unshift(row); return row; },
    async patchUsed(id, p) { Object.assign(mem.used.find((u) => u.id === id), p); },
    async deleteUsed(id) { mem.used = mem.used.filter((u) => u.id !== id); },
    async uploadUsed(file) { return URL.createObjectURL(file); },
    async docUrls(paths) { return paths.map(() => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#EEF1F5"/><text x="300" y="200" text-anchor="middle" font-size="24" fill="#5B677A">미리보기: 견적서 사진 자리</text></svg>')); },
    async leads(since) { return mem.leads.filter((l) => l.created_at >= since); },
    async settings() { return { ...mem.settings }; },
    async resend(id) { const l = mem.leads.find((x) => x.id === id); if (l) l.sms_status = 'queued'; },
    async saveSettings(p) { Object.assign(mem.settings, p); }
  };
}

/* ---------- 화면 전환 / 로그인 ---------- */
const state = { role: null, perms: [], cars: [], leads: [], settings: null, range: 'all', editing: null, pickedTheme: null, pendingImage: null };

const VIEWS = ['cars', 'used', 'leads', 'sms', 'theme', 'info', 'team'];
const VIEW_PERM = { cars: 'cars', used: 'used', leads: 'leads', sms: 'sms', theme: 'design', info: 'info', team: '_dev' };
const PERM_NAME = { cars: '신차 관리', used: '중고렌트', leads: '상담 목록', sms: '문자 설정', design: '사이트 디자인', info: '사이트 정보' };
const ROLE_NAME = { dev: '개발자', sales: '판매관리자' };
const can = (view) => state.role === 'dev' || state.perms.includes(VIEW_PERM[view]);
function show(view) {
  if (!can(view)) view = VIEWS.find(can);
  if (!view) return;
  $$('[data-section]').forEach((s) => s.classList.toggle('hidden', s.dataset.section !== view));
  $$('.side [data-view]').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  history.replaceState(null, '', '#' + view);
  ({ cars: loadCars, used: loadUsed, leads: loadLeads, sms: loadSms, theme: loadTheme, info: loadInfo, team: loadTeam })[view]?.().catch((e) => toast('불러오기 실패: ' + e.message));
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
  checkSmsHealth(); setInterval(checkSmsHealth, 60e3);
}

/* ---------- 문자 이상 경고 (모든 화면 맨 위 빨간 띠) ---------- */
async function checkSmsHealth() {
  const box = $('#smsAlert'); if (!box) return;
  try {
    const s = await api.settings();
    if (!s || !('sms_balance' in s) && !('sms_worker_seen' in s)) { box.classList.add('hidden'); return; }
    let leads = [];
    try { leads = await api.leads(new Date(Date.now() - 24 * HOUR).toISOString()); } catch { /* 상담 권한 없음 */ }
    const old = (l) => Date.now() - Date.parse(l.created_at) > 3 * 60e3;
    const waiting = leads.filter((l) => l.sms_status === 'queued' && old(l)).length;
    const lost = leads.filter((l) => ['expired', 'failed'].includes(l.sms_status)).length;
    const msgs = [];
    if (s.sms_balance != null && s.sms_balance < (s.sms_low_balance ?? 3000)) msgs.push(`문자 잔액이 <b>${won(s.sms_balance)}원</b> 남았어요. 솔라피에서 충전해 주세요 (약 ${won(Math.floor(s.sms_balance / 20))}건).`);
    if (waiting) msgs.push(`문자가 못 나가고 있는 상담이 <b>${waiting}건</b> 있어요. 잔액이나 홈서버를 확인해 주세요. 상담 내용은 목록에 저장돼 있어요.`);
    if (lost) msgs.push(`최근 24시간 동안 문자를 못 보낸 상담이 <b>${lost}건</b> 있어요. 상담 목록에서 직접 확인해 주세요.`);
    if (s.sms_enabled && s.sms_worker_seen && Date.now() - Date.parse(s.sms_worker_seen) > 10 * 60e3) {
      msgs.push(`홈서버 문자 발송기가 <b>${Math.round((Date.now() - Date.parse(s.sms_worker_seen)) / 60e3)}분째</b> 응답이 없어요. 신청은 저장되고 홈서버가 켜지면 문자가 나가요.`);
    }
    box.innerHTML = msgs.length ? `<b class="ttl">⚠ 상담 문자 확인 필요</b><ul>${msgs.map((m) => `<li>${m}</li>`).join('')}</ul>${can('leads') ? '<button class="btn btn-sm" type="button" data-go="leads">상담 목록 보기</button>' : ''}${can('sms') ? ' <button class="btn btn-sm" type="button" data-go="sms">문자 설정</button>' : ''}` : '';
    box.classList.toggle('hidden', !msgs.length);
  } catch { /* 경고 확인 실패는 조용히 */ }
}
$('#smsAlert').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) show(b.dataset.go); });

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
      <td>${c.badge ? `<span class="pill p-skip">${esc(c.badge)}</span>` : '-'}${c.instant ? `<br><span class="pill p-bad" style="margin-top:4px">즉시출고${c.stock ? ' ' + c.stock + '대' : ''}</span>` : ''}${c.price_table?.length ? `<br><small class="muted">조건표 ${c.price_table.length}줄</small>` : ''}</td>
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
  carForm.elements.instant.checked = !!v.instant; carForm.elements.stock.value = v.stock || '';
  $('#ptbl').innerHTML = ''; (Array.isArray(v.price_table) ? v.price_table : []).forEach(ptRow);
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
try { const o = JSON.parse(localStorage.getItem(CUT_KEY) || '{}'); for (const k of ['hq', 'fade', 'edge', 'shadow']) if (k in o) cutOpts.elements[k][k === 'hq' || k === 'fade' ? 'checked' : 'value'] = o[k]; } catch {}
const readOpts = () => ({ hq: cutOpts.elements.hq.checked, fade: cutOpts.elements.fade.checked, edge: cutOpts.elements.edge.value, shadow: cutOpts.elements.shadow.value });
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
  if (opts.fade !== false && y1 >= H - 3) { // 원본에서 아래가 잘려 있으면 끝을 서서히 사라지게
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
cutOpts.elements.fade.addEventListener('change', () => { saveOpts(); if (state.rawCut && state.beforeCut) runCut(true); });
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
      sort: state.editing?.sort ?? ((state.cars.at(-1)?.sort || 0) + 10), image_url: state.editing?.image_url ?? null,
      instant: f.instant.checked, stock: Math.max(0, Math.min(999, Number(f.stock.value) || 0)), price_table: readPt()
    };
    if (state.pendingImage) row.image_url = await api.upload(state.pendingImage);
    if (row.price_table === null) { btn.disabled = false; return; }
    const saved = await api.saveCar(row);
    carForm.classList.add('hidden'); toast('저장했습니다. 홈페이지에 바로 반영돼요'); await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
  finally { btn.disabled = false; }
});

/* ---------- 상담 목록 ---------- */
/* ---------- 셀프 견적 조건표 ---------- */
function ptRow(r = {}) {
  const d = document.createElement('div'); d.className = 'ptrow';
  d.innerHTML = `<input list="ptTerms" placeholder="60개월" aria-label="계약 기간" value="${esc(r.term || '')}"><input list="ptDeps" placeholder="선수금 10%" aria-label="선수금·보증금" value="${esc(r.deposit || '')}"><input list="ptMiles" placeholder="연 2만km" aria-label="연 주행거리" value="${esc(r.mileage || '')}"><input inputmode="numeric" placeholder="월 납입금(원)" aria-label="월 납입금" value="${r.monthly ? won(r.monthly) : ''}"><button class="btn btn-sm btn-danger" type="button" aria-label="이 조건 빼기">✕</button>`;
  $('button', d).addEventListener('click', () => d.remove());
  $('#ptbl').appendChild(d); return d;
}
// 조건표 읽기: 빈 줄은 무시, 금액이 없으면 알려 주고 저장을 멈춤(null)
function readPt() {
  const out = [];
  for (const d of $$('#ptbl .ptrow')) {
    const [t, dp, m, p] = $$('input', d).map((i) => i.value.trim());
    if (!t && !dp && !m && !p) continue;
    const monthly = Number(p.replace(/[^0-9]/g, ''));
    if (!monthly) { toast('조건표에 월 납입금이 빠진 줄이 있어요'); return null; }
    out.push({ term: t, deposit: dp, mileage: m, monthly });
  }
  return out.slice(0, 60);
}
$('#ptAdd').addEventListener('click', () => { const last = $$('#ptbl .ptrow').at(-1); const v = last ? $$('input', last).map((i) => i.value) : []; $('input:last-of-type', ptRow({ term: v[0], deposit: v[1], mileage: v[2] })).focus(); });
$('#ptPaste').addEventListener('click', () => {
  const txt = prompt('엑셀에서 4칸(기간 · 선수금 · 주행거리 · 월 납입금)을 줄째 복사해서 붙여넣으세요.\n예) 60개월\t선수금 10%\t연 2만km\t450000');
  if (!txt) return;
  let n = 0;
  txt.split(/\r?\n/).forEach((line) => {
    const c = line.split(/\t|,(?=\s*\S)/).map((x) => x.trim());
    if (c.length >= 4 && Number(c[3].replace(/[^0-9]/g, ''))) { ptRow({ term: c[0], deposit: c[1], mileage: c[2], monthly: Number(c[3].replace(/[^0-9]/g, '')) }); n++; }
  });
  toast(n ? `조건 ${n}줄을 넣었어요` : '읽을 수 있는 줄이 없어요. 4칸(기간·선수금·주행거리·월 납입금)인지 확인해 주세요');
});

const SMS_LABEL = { sent: ['발송됨', 'p-ok'], skipped_dup: ['생략 (같은 번호 중복)', 'p-skip'], skipped_cap: ['생략 (하루 상한)', 'p-skip'], blocked_ip: ['차단 (같은 IP 과다)', 'p-bad'], disabled: ['알림 꺼짐', 'p-gray'], failed: ['발송 실패', 'p-bad'], pending: ['처리 중', 'p-gray'], queued: ['보내는 중 (홈서버)', 'p-skip'], expired: ['못 보냄 (24시간 지남)', 'p-bad'] };
const RESENDABLE = ['failed', 'expired', 'skipped_dup', 'skipped_cap', 'disabled', 'sent'];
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
const KIND = { quote: ['상담', ''], self: ['셀프견적', 'k-self'], verify: ['견적검증', 'k-verify'], used: ['중고렌트', 'k-used'] };
function leadDetail(l) {
  const d = l.detail || {};
  if (l.kind === 'self') return [d.term, d.deposit, d.mileage, d.monthly ? `월 ${won(d.monthly)}원` : ''].filter(Boolean).join(' · ');
  return '';
}
function renderLeads() {
  const since = rangeStart(state.range).toISOString();
  const list = state.leads.filter((l) => l.created_at >= since);
  $('#leadRows').innerHTML = list.length ? list.map((l) => {
    const [lab, cls] = SMS_LABEL[l.sms_status] || [l.sms_status, 'p-gray'];
    const [kn, kc] = KIND[l.kind || 'quote'] || KIND.quote;
    const det = leadDetail(l), att = l.attachments || [];
    return `<tr><td style="white-space:nowrap">${fmtTime(l.created_at)}</td><td><span class="kind ${kc}">${kn}</span></td><td><b>${esc(l.name)}</b></td>
      <td style="white-space:nowrap"><a href="tel:${esc(l.phone)}" style="font-weight:700">${esc(fmtPhone(l.phone))}</a></td>
      <td>${esc(l.customer_type)}</td><td>${esc(l.car_name)}${det ? `<br><small class="muted">${esc(det)}</small>` : ''}${att.length ? `<br><button class="btn btn-sm" type="button" data-docs="${esc(l.id)}">견적서 사진 ${att.length}장 보기</button>` : ''}</td><td class="muted">${esc(l.memo) || '-'}</td>
      <td><span class="pill ${cls}" ${l.sms_error ? `title="${esc(l.sms_error)}"` : ''}>${lab}</span>${l.sms_body && RESENDABLE.includes(l.sms_status) ? `<br><button class="btn btn-sm" type="button" data-resend="${esc(l.id)}" style="margin-top:4px">다시 보내기</button>` : ''}</td></tr>`;
  }).join('') : '<tr><td colspan="8" class="muted" style="padding:40px;text-align:center">이 기간에 들어온 신청이 없습니다.</td></tr>';
}
$('#leadRows').addEventListener('click', async (e) => {
  const rs = e.target.closest('[data-resend]');
  if (rs) {
    if (!confirm('이 상담 문자를 지금 받는 번호로 다시 보낼까요? (문자 비용이 나가요)')) return;
    rs.disabled = true;
    try { await api.resend(rs.dataset.resend); toast('보낼 문자에 넣었어요. 홈서버가 몇 초 안에 보냅니다'); await loadLeads(); }
    catch (err) { rs.disabled = false; toast('다시 보내기 실패: ' + err.message + (/function|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/013_sms_homeserver.sql을 먼저 실행해 주세요' : '')); }
    return;
  }
  const b = e.target.closest('[data-docs]'); if (!b) return;
  const l = state.leads.find((x) => String(x.id) === b.dataset.docs); if (!l) return;
  const body = $('#docBody'); body.innerHTML = '<p class="muted">불러오는 중…</p>'; $('#docDlg').showModal();
  try { const urls = await api.docUrls(l.attachments); body.innerHTML = urls.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="견적서 사진 ${i + 1}"></a>`).join(''); }
  catch (err) { body.innerHTML = `<p class="muted">사진을 열지 못했어요: ${esc(err.message)}</p>`; }
});
$('#docClose').addEventListener('click', () => $('#docDlg').close());
$('#leadFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-range]'); if (!b) return;
  state.range = b.dataset.range; $$('#leadFilters button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); renderLeads();
});
$('#csv').addEventListener('click', () => {
  const since = rangeStart(state.range).toISOString();
  const rows = [['신청시각', '종류', '이름', '연락처', '구분', '희망차종', '조건', '문의내용', '문자']].concat(
    state.leads.filter((l) => l.created_at >= since).map((l) => [fmtTime(l.created_at), (KIND[l.kind || 'quote'] || KIND.quote)[0], l.name, fmtPhone(l.phone), l.customer_type, l.car_name, leadDetail(l), l.memo, (SMS_LABEL[l.sms_status] || [l.sms_status])[0]]));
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

/* ---------- 중고렌트 ---------- */
const usedForm = $('#usedForm');
state.uf = 'sale';
const ymText = (v) => (String(v || '').length >= 6 ? `${String(v).slice(0, 4)}.${String(v).slice(4, 6)}` : v || '');
state.useller = '';
const sellerOf = (u) => (u.encar_id && state.usedSellers?.[u.encar_id]) || null;
const sellerKey = (u) => { const s = sellerOf(u); return s ? s.seller_id || s.seller_name : (u.encar_id ? '?' : 'manual'); };
async function loadUsed() {
  const [used, sellers] = await Promise.all([api.usedList(), api.usedSellers()]);
  state.used = used; state.usedSellers = Object.fromEntries(sellers.map((x) => [x.encar_id, x]));
  // 판매자 고르기 (관리자만 보임)
  const names = {}; state.used.forEach((u) => { const s = sellerOf(u); const k = sellerKey(u); names[k] = s ? (s.seller_name ? `${s.seller_name} (${s.seller_id})` : s.seller_id) : k === 'manual' ? '직접 등록' : '판매자 미확인'; });
  const sel = $('#usedSeller');
  if (!(state.useller in names)) state.useller = '';
  sel.innerHTML = '<option value="">전체 판매자</option>' + Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([k, v]) => `<option value="${esc(k)}">${esc(v)} · ${state.used.filter((u) => sellerKey(u) === k).length}대</option>`).join('');
  sel.value = state.useller;
  const g = { sale: (u) => u.visible && u.status === 'sale', sold: (u) => u.visible && u.status === 'sold', hidden: (u) => !u.visible };
  const bySeller = (u) => !state.useller || sellerKey(u) === state.useller;
  $$('[data-ufc]').forEach((el) => { el.textContent = state.used.filter((u) => g[el.dataset.ufc](u) && bySeller(u)).length; });
  const list = state.used.filter((u) => g[state.uf](u) && bySeller(u));
  $('#usedRows').innerHTML = list.length ? list.map((u) => `
    <tr class="${u.visible ? '' : 'off'}">
      <td>${u.photos?.[0] ? `<img class="thumb" src="${esc(u.photos[0])}" alt="">` : '<span class="thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:#8A94A3">사진 없음</span>'}</td>
      <td><b>${esc(u.title)}</b><br><small class="muted">${esc([ymText(u.year_month), u.mileage != null ? won(u.mileage) + 'km' : '', u.fuel, u.photos?.length ? `사진 ${u.photos.length}장` : ''].filter(Boolean).join(' · '))}</small>${u.encar_url ? `<br><a class="muted" style="font-size:12px" href="${esc(u.encar_url)}" target="_blank" rel="noopener">엔카 ↗</a>` : ''}${u.encar_id ? ' <span class="pill p-gray">자동</span>' : ''}${sellerOf(u) ? `<br><small class="seller-tag">판매자 ${esc(sellerOf(u).seller_name || sellerOf(u).seller_id)}${sellerOf(u).seller_name ? ` · ${esc(sellerOf(u).seller_id)}` : ''}</small>` : ''}</td>
      <td class="price">${u.monthly_fee ? `월 ${won(u.monthly_fee)}만원` : '-'}</td>
      <td>${u.residual_month ? u.residual_month + '개월' : '-'}</td>
      <td>${u.status === 'sold' ? `<span class="pill p-bad">판매완료</span>${u.sold_at ? `<br><small class="muted">${fmtTime(u.sold_at)}</small>` : ''}` : '<span class="pill p-ok">판매중</span>'}</td>
      <td><button class="sw" type="button" role="switch" aria-checked="${u.visible}" aria-label="${esc(u.title)} 홈페이지 노출" data-uvis="${esc(u.id)}"></button></td>
      <td><div style="display:flex;flex-direction:column;gap:6px"><button class="btn btn-sm" type="button" data-uedit="${esc(u.id)}">수정</button><button class="btn btn-sm" type="button" data-ustat="${esc(u.id)}">${u.status === 'sold' ? '판매중으로' : '판매완료로'}</button><button class="btn btn-sm btn-danger" type="button" data-udel="${esc(u.id)}">삭제</button></div></td>
    </tr>`).join('') : `<tr><td colspan="7" class="muted" style="padding:40px;text-align:center">${{ sale: '판매중인 매물이 없어요. 엔카 수집기 연결 후 새 매물이 자동으로 올라와요.', sold: '판매완료된 매물이 없어요.', hidden: '숨긴 매물이 없어요.' }[state.uf]}</td></tr>`;
}
$('#usedSeller').addEventListener('change', (e) => { state.useller = e.target.value; loadUsed().catch((err) => toast(err.message)); });
$('#usedFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-uf]'); if (!b) return;
  state.uf = b.dataset.uf; $$('#usedFilters button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); loadUsed().catch((err) => toast(err.message));
});
$('#usedRows').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  const u = state.used.find((x) => x.id === (t.dataset.uvis || t.dataset.uedit || t.dataset.ustat || t.dataset.udel));
  if (!u) return;
  try {
    if (t.dataset.uedit) return openUsed(u);
    if (t.dataset.uvis) { await api.patchUsed(u.id, { visible: !u.visible }); toast(u.visible ? '홈페이지에서 숨겼어요' : '홈페이지에 노출해요'); }
    if (t.dataset.ustat) { const st = u.status === 'sold' ? 'sale' : 'sold'; await api.patchUsed(u.id, { status: st, sold_at: st === 'sold' ? new Date().toISOString() : null }); toast(st === 'sold' ? '판매완료로 옮겼어요' : '판매중으로 되돌렸어요'); }
    if (t.dataset.udel) {
      if (!confirm(`${u.title}을(를) 삭제할까요?${u.encar_id ? '\n엔카에 아직 판매중이면 수집기가 다시 올릴 수 있어요. 홈페이지에서 빼려면 "노출"을 끄는 걸 추천해요.' : ''}`)) return;
      await api.deleteUsed(u.id); toast('삭제했어요');
    }
    await loadUsed();
  } catch (err) { toast('저장 실패: ' + err.message + (/used_cars|schema cache|relation/i.test(err.message) ? ' — Supabase에서 supabase/009_pages_used.sql을 먼저 실행해 주세요' : '')); }
});
const U_KEYS = ['title', 'manufacturer', 'model', 'year_month', 'mileage', 'fuel', 'color', 'monthly_fee', 'residual_month', 'deposit_price', 'advance_price', 'one_line', 'contents', 'encar_url'];
const U_NUM = ['mileage', 'monthly_fee', 'residual_month', 'deposit_price', 'advance_price'];
function paintUPhotos() {
  $('#uPhotos').innerHTML = state.uPhotos.map((p, i) => `<figure class="${i ? '' : 'first'}"><img src="${esc(p)}" alt=""><button type="button" data-uph="${i}" aria-label="사진 ${i + 1} 빼기">×</button></figure>`).join('');
}
function openUsed(u) {
  state.uEditing = u || null; state.uPhotos = [...(u?.photos || [])];
  usedForm.reset(); usedForm.classList.remove('hidden');
  $('#usedFormTitle').textContent = u ? '중고렌트 수정' : '중고렌트 직접 등록';
  U_KEYS.forEach((k) => { usedForm.elements[k].value = u?.[k] ?? ''; });
  usedForm.elements.visible.checked = u ? u.visible !== false : true;
  paintUPhotos(); usedForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); usedForm.elements.title.focus();
}
$('#newUsed').addEventListener('click', () => openUsed(null));
$('#cancelUsed').addEventListener('click', () => usedForm.classList.add('hidden'));
$('#uPhotos').addEventListener('click', (e) => { const b = e.target.closest('[data-uph]'); if (!b) return; state.uPhotos.splice(Number(b.dataset.uph), 1); paintUPhotos(); });
$('#uPhotoIn').addEventListener('change', async (e) => {
  const files = [...e.target.files].slice(0, 30); e.target.value = '';
  for (const f of files) {
    try { const small = await shrink(f); state.uPhotos.push(await api.uploadUsed(small)); paintUPhotos(); }
    catch (err) { toast('사진 올리기 실패: ' + err.message); }
  }
});
usedForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = usedForm.elements, row = { id: state.uEditing?.id };
  U_KEYS.forEach((k) => { const v = f[k].value.trim(); row[k] = U_NUM.includes(k) ? (v === '' ? null : Number(v.replace(/[^0-9]/g, '')) || 0) : v; });
  row.year_month = String(row.year_month || '').replace(/[^0-9]/g, '').slice(0, 6);
  if (!row.title) return toast('차량 제목을 넣어 주세요');
  if (row.encar_url && !/^https:\/\//.test(row.encar_url)) return toast('엔카 주소는 https://로 시작해야 해요');
  row.photos = state.uPhotos; row.visible = f.visible.checked;
  if (!state.uEditing) { row.status = 'sale'; row.sort = 100; }
  const btn = $('button[type="submit"]', usedForm); btn.disabled = true;
  try { await api.saveUsed(row); usedForm.classList.add('hidden'); toast('저장했어요. 홈페이지 중고렌트에 바로 반영돼요'); await loadUsed(); }
  catch (err) { toast('저장 실패: ' + err.message + (/used_cars|schema cache|relation/i.test(err.message) ? ' — Supabase에서 supabase/009_pages_used.sql을 먼저 실행해 주세요' : '')); }
  finally { btn.disabled = false; }
});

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
  $('#lowBalLine').hidden = !('sms_low_balance' in s);
  if ('sms_low_balance' in s) smsForm.elements.sms_low_balance.value = s.sms_low_balance;
  $$('input[name="sms_format"]', smsForm).forEach((r) => (r.checked = r.value === s.sms_format));
  $('#alertOn').setAttribute('aria-checked', String(s.alert_enabled !== false));
  smsForm.elements.alert_recipients.value = (s.alert_recipients || []).map(fmtPhone).join(', ');
  const kDay = new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10), sentA = s.alert_sent || {};
  const AN = { blocked_ip: 'IP 차단', skipped_cap: '하루 상한', sms_failed: '발송 실패' };
  const hit = Object.keys(AN).filter((k) => sentA[k] === kDay).map((k) => AN[k]);
  $('#alertToday').textContent = 'alert_enabled' in s ? (hit.length ? `오늘 보낸 알림: ${hit.join(', ')}` : '오늘 보낸 알림 없음') : '이 기능을 쓰려면 Supabase에서 supabase/008_abuse_alert.sql을 실행해 주세요';
  const today = await api.leads(kstDayStart().toISOString());
  const sent = today.filter((l) => ['sent', 'queued'].includes(l.sms_status)).length;
  // 홈서버 문자 발송기 상태
  const hs = $('#hsState');
  if (!('sms_worker_seen' in s)) hs.innerHTML = '<span class="pill p-gray">설정 전</span> Supabase에서 supabase/013_sms_homeserver.sql을 실행해 주세요';
  else if (!s.sms_worker_seen) hs.innerHTML = '<span class="pill p-bad">연결 안 됨</span> 홈서버에 솔라피·토큰 설정이 아직 없어요';
  else {
    const ago = Math.round((Date.now() - Date.parse(s.sms_worker_seen)) / 1000);
    const okNow = ago < 120;
    hs.innerHTML = `<span class="pill ${okNow ? 'p-ok' : 'p-bad'}">${okNow ? '정상' : '응답 없음'}</span> 마지막 확인 ${ago < 60 ? ago + '초' : ago < 3600 ? Math.round(ago / 60) + '분' : Math.round(ago / 3600) + '시간'} 전${s.sms_worker_ip ? ` · 홈서버 주소 ${esc(s.sms_worker_ip)}` : ''}${okNow ? '' : '<br><small class="muted">홈서버가 꺼져 있거나 인터넷이 끊겼어요. 신청은 저장되고, 홈서버가 다시 켜지면 밀린 문자가 나가요(24시간 이내).</small>'}`
      + (s.sms_balance != null ? `<br>솔라피 잔액 <b class="${s.sms_balance < (s.sms_low_balance ?? 3000) ? 'bad-num' : ''}">${won(s.sms_balance)}원</b> <small class="muted">(약 ${won(Math.floor(s.sms_balance / 20))}건 · ${fmtTime(s.sms_balance_at)} 확인 · 3시간마다)</small>` : '<br><small class="muted">솔라피 잔액: 아직 확인 전 (홈서버가 3시간마다 확인)</small>');
  }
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
  if ('sms_low_balance' in (state.settings || {})) patch.sms_low_balance = int('sms_low_balance', 0, 1000000);
  if (patch.sms_enabled && !patch.sms_recipients.length) toast('받는 번호가 없으면 문자가 가지 않아요');
  try { await api.saveSettings(patch); toast('설정을 저장했습니다'); await loadSms(); checkSmsHealth(); } catch (err) { toast('저장 실패: ' + err.message); }
});

/* ---------- 사이트 디자인 ---------- */
const THEME_NAME = { blue: '블루', ice: '아이스 라이트', charcoal: '차콜', mono: '모노', midnight: '다크', red: 'SK 레드' };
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
  fillSide();
}
$$('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => { state.pickedTheme = b.dataset.themeOpt; paintTheme(); }));
const dbHint = (err) => /video_main_list/i.test(err.message) ? ' — Supabase에서 supabase/004_video_slides.sql을 먼저 실행해 주세요' : /video_/i.test(err.message) ? ' — Supabase에서 supabase/003_videos.sql을 먼저 실행해 주세요' : /check constraint|column .* does not exist|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/011_theme_red.sql을 먼저 실행해 주세요' : '';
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

/* ---------- 메인 오른쪽 카드 ---------- */
const sideForm = $('#sideForm');
const SIDE_KEYS = ['side_tag', 'side_title', 'side_desc', 'side_points', 'side_btn', 'tv_title'];
const SIDE_DEFAULT = {
  dealer: { side_tag: 'SK렌터카 정식 대리점', side_title: 'SK렌터카\n정식 대리점\n중앙센터', side_desc: 'SK렌터카와 정식 계약한 대리점이 견적부터 출고까지 직접 상담합니다.', side_points: 'SK렌터카 정식 계약 대리점\n이번 달 특판 조건 바로 안내\n계약부터 출고까지 1:1 전담', side_btn: '무료 견적 받기' },
  video: { side_tag: 'ON AIR', side_title: '상담 영상\n먼저 보고\n결정하세요', side_desc: '누가 상담하는지 영상으로 먼저 확인하세요.', side_points: '', side_btn: '영상 보기' }
};
function fillSide() {
  const s = state.settings || {};
  const mode = s.side_mode === 'video' ? 'video' : 'dealer';
  sideForm.elements.side_mode.value = mode;
  SIDE_KEYS.forEach((k) => { sideForm.elements[k].value = s[k] ?? (SIDE_DEFAULT[mode][k] ?? (k === 'tv_title' ? '상담 영상' : '')); });
}
// 종류를 바꾸면, 아직 손대지 않은 기본 문구는 그 종류의 기본 문구로 바꿔 줌
$$('input[name=side_mode]', sideForm).forEach((r) => r.addEventListener('change', () => {
  const to = r.value, from = to === 'video' ? 'dealer' : 'video';
  Object.entries(SIDE_DEFAULT[to]).forEach(([k, v]) => {
    const el = sideForm.elements[k];
    if (!el.value.trim() || el.value.trim() === SIDE_DEFAULT[from][k]) el.value = v;
  });
}));
sideForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = sideForm.elements;
  const clip = (t, n) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, n).join('\n');
  const patch = { side_mode: f.side_mode.value === 'video' ? 'video' : 'dealer' };
  SIDE_KEYS.forEach((k) => { patch[k] = f[k].value.trim(); });
  patch.side_title = clip(patch.side_title, 3); patch.side_points = clip(patch.side_points, 4);
  if (!patch.side_title) return toast('큰 제목을 넣어 주세요');
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); fillSide(); toast('저장했습니다. 홈페이지에 바로 반영돼요'); }
  catch (err) { toast('저장 실패: ' + err.message + (/side_|tv_title|column|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/012_side_privacy.sql을 먼저 실행해 주세요' : '')); }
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
const INFO_KEYS = ['brand_partner', 'brand', 'dealer_badge', 'phone', 'hours', 'company_name', 'ceo', 'biz_no', 'address', 'privacy_name', 'privacy_phone', 'privacy_email'];
async function loadInfo() {
  const s = state.settings = await api.settings();
  INFO_KEYS.forEach((k) => { infoForm.elements[k].value = s[k] ?? ''; });
}
infoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const patch = {}; INFO_KEYS.forEach((k) => { patch[k] = infoForm.elements[k].value.trim(); });
  if (!patch.brand) return toast('로고 이름을 넣어 주세요');
  if (!/^[0-9-]{7,15}$/.test(patch.phone)) return toast('대표번호를 숫자와 -로 넣어 주세요 (예: 1588-0000)');
  if (patch.privacy_phone && !/^[0-9-]{7,15}$/.test(patch.privacy_phone)) return toast('보호책임자 연락처를 숫자와 -로 넣어 주세요');
  if (patch.privacy_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.privacy_email)) return toast('보호책임자 이메일을 확인해 주세요');
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); toast('저장했습니다. 홈페이지에 바로 반영돼요'); }
  catch (err) { toast('저장 실패: ' + err.message + (/column|schema cache|brand|company|privacy/i.test(err.message) ? ' — Supabase에서 supabase/012_side_privacy.sql을 먼저 실행해 주세요' : '')); }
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
