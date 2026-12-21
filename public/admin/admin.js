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
    async me(uid) { const r = must(await sb.from('admins').select('*').eq('user_id', uid).maybeSingle()); return r ? { role: r.role || 'dev', perms: r.perms || ['cars', 'leads'], memo: r.memo || '' } : null; },
    async team() { return must(await sb.from('admins').select('*').order('created_at')); },
    async assign(email, role, memo, perms) { must(await sb.rpc('admin_assign', { p_email: email, p_role: role, p_memo: memo || null, p_perms: perms })); },
    async sendAssign(id) { return must(await sb.rpc('lead_send_assign', { p_lead: id })); },
    async createAdmin(email, pw, role, memo, perms) { return must(await sb.rpc('admin_create_user', { p_email: email, p_password: pw || null, p_role: role, p_memo: memo || null, p_perms: perms })); },
    async setPerms(uid, perms) { must(await sb.rpc('admin_set_perms', { p_user: uid, p_perms: perms })); },
    async unassign(uid) { must(await sb.rpc('admin_remove', { p_user: uid })); },
    async staff() { const r = await sb.rpc('staff_list'); return r.error ? null : r.data; },
    async setStaff(uid, phone, on, order) { must(await sb.rpc('admin_set_staff', { p_user: uid, p_phone: phone, p_assign_on: on, p_order: order })); },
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
    async leadsAll(sinceIso) {
      const out = []; for (let from = 0; ; from += 1000) {
        const part = must(await sb.from('leads').select('id,created_at,kind,car_id,used_car_id,car_name,customer_type,detail,sms_status,status,assignee,contracted_at,source,keyword').gte('created_at', sinceIso).order('created_at').range(from, from + 999));
        out.push(...part); if (part.length < 1000) return out;
      }
    },
    async visits(sinceDay) { const r = await sb.from('visit_daily').select('*').gte('day', sinceDay).limit(20000); if (r.error) throw new Error(r.error.message); return r.data; },
    async costs() { const r = await sb.from('monthly_costs').select('*'); return r.error ? null : r.data; },
    async saveCost(month, ad_cost) { must(await sb.from('monthly_costs').upsert({ month, ad_cost, updated_at: new Date().toISOString() })); },
    async skReport() { const r = await sb.from('sk_report').select('*').eq('id', 1).maybeSingle(); return r.error ? null : r.data; },
    async syncReport() { const r = await sb.from('sync_report').select('*').order('seller_name'); return r.error ? null : r.data; },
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
    async updateLead(id, patch) { must(await sb.from('leads').update(patch).eq('id', id)); },
    async leads(sinceIso) { // 1000건이 넘어도 전부 (1000건씩 나눠 받음)
      const out = []; for (let from = 0; ; from += 1000) {
        const part = must(await sb.from('leads').select('*').gte('created_at', sinceIso).order('created_at', { ascending: false }).range(from, from + 999));
        out.push(...part); if (part.length < 1000) return out;
      }
    },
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
      { id: 'd3', brand: 'BMW', name: '520i M 스포츠', trim: '가솔린 · 2.0', category: '수입', monthly_price: 790000, term_text: '48개월', deposit_text: '선수금 20%', mileage_text: '연 2만km', badge: '특판', body_type: 'sedan', featured: false, visible: false, sort: 30 },
      { id: 'd4', brand: '기아', name: '셀토스', trim: '1.6 가솔린 터보 트렌디 2WD · 하이브리드(G)', category: '국산', monthly_price: 208700, term_text: '48개월', deposit_text: '보증금 상담', mileage_text: '주행거리 상담', badge: '즉시출고', body_type: 'suv', featured: false, visible: true, sort: 500, instant: true, stock: 20, source: 'skdirect', sk_prod_id: 'MP0000000627', image_url: null, image_custom: false, sk_info: { images: ['/img/og.jpg'] } },
      { id: 'd5', brand: '현대', name: '투싼', trim: '가솔린 1.6 터보 H-픽 4WD · 휘발유', category: '국산', monthly_price: 301000, term_text: '48개월', deposit_text: '보증금 상담', mileage_text: '주행거리 상담', badge: '', body_type: 'suv', featured: false, visible: true, sort: 500, instant: false, stock: 0, source: 'skdirect', sk_prod_id: 'MP0000000700', image_url: null, image_custom: false, sk_info: { images: [] } }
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
    settings: { theme: 'blue', video_main_id: 'WipGGQcNIBs', video_main_title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!', video_shorts_id: 't0Nz3regnoE', video_shorts_title: '차찾남 쇼츠', video_main_list: [{ id: 'WipGGQcNIBs', title: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!' }], show_stats: false, stat_quotes: 0, stat_month: 0, stat_total: 0, sms_enabled: true, sms_recipients: ['01011112222'], sms_format: 'short', dedupe_hours: 24, ip_per_hour: 3, daily_cap: 30, alert_enabled: true, alert_recipients: ['01099990000'], alert_sent: {}, sms_balance: 2800, sms_low_balance: 3000, auto_assign: true, assign_sms: false, sms_worker_seen: new Date(now - 30e3).toISOString(), sms_balance_at: new Date(now - 3600e3).toISOString(), brand: '중앙센터', brand_partner: 'SK렌터카', dealer_badge: 'SK렌터카 정식 대리점', phone: '0000-0000', company_name: '', ceo: '', biz_no: '', address: '', hours: '평일 09:00~18:00', side_mode: 'dealer', side_tag: 'SK렌터카 정식 대리점', side_title: 'SK렌터카\n정식 대리점\n중앙센터', side_desc: 'SK렌터카와 정식 계약한 대리점이 견적부터 출고까지 직접 상담합니다.', side_points: 'SK렌터카 정식 계약 대리점\n이번 달 특판 조건 바로 안내\n계약부터 출고까지 1:1 전담', side_btn: '무료 견적 받기', tv_title: '상담 영상', privacy_name: '', privacy_phone: '', privacy_email: '' },
    used: [
      { id: 'u1', encar_id: '41234567', title: '현대 더 뉴 그랜저 2.5 캘리그래피', manufacturer: '현대', model: '그랜저', year_month: '202305', mileage: 18000, fuel: '가솔린', monthly_fee: 69, residual_month: 32, photos: [], status: 'sale', visible: true, encar_url: 'https://fem.encar.com/cars/detail/41234567', contents: '', created_at: new Date(now - 5 * HOUR).toISOString() },
      { id: 'u2', encar_id: '41234568', title: '기아 쏘렌토 하이브리드 시그니처', manufacturer: '기아', model: '쏘렌토', year_month: '202402', mileage: 9000, fuel: '하이브리드', monthly_fee: 85, residual_month: 44, photos: [], status: 'sold', sold_at: new Date(now - 20 * HOUR).toISOString(), visible: true, encar_url: '', contents: '', created_at: new Date(now - 50 * HOUR).toISOString() }
    ],
    team: [{ user_id: 'demo', email: 'demo@미리보기', role: 'dev', perms: [], memo: '개발자', created_at: new Date(now - 72 * HOUR).toISOString() },
      { user_id: 's1', email: 'ehfql2005@jungang.local', role: 'sales', perms: ['cars', 'leads', 'leads_all'], memo: '조호정', phone: '01099990000', assign_on: false, assign_order: 100, created_at: new Date(now - 48 * HOUR).toISOString() },
      { user_id: 's2', email: 'sxn0112@jungang.local', role: 'sales', perms: ['leads'], memo: '김선영', phone: '01011110001', assign_on: true, assign_order: 1, created_at: new Date(now - 40 * HOUR).toISOString() },
      { user_id: 's3', email: 'son159@jungang.local', role: 'sales', perms: ['leads'], memo: '손현준', phone: '', assign_on: true, assign_order: 2, created_at: new Date(now - 30 * HOUR).toISOString() }]
  };
  api = {
    async session() { return { user: { id: 'demo', email: 'demo@미리보기' } }; },
    async login() {}, async logout() { location.reload(); }, async changePassword() {},
    async me() { const q = new URLSearchParams(location.search); return q.get('role') === 'sales' ? { role: 'sales', perms: (q.get('perms') || 'cars,leads').split(',') } : { role: 'dev', perms: [] }; },
    async team() { return mem.team; },
    async staff() { return mem.team.map((a, i) => ({ user_id: a.user_id, name: a.memo || showId(a.email), assign_on: !!a.assign_on, assign_order: a.assign_order ?? 100, has_phone: !!a.phone })); },
    async setStaff(uid, phone, on, order) { Object.assign(mem.team.find((a) => a.user_id === uid), { phone, assign_on: on, assign_order: order }); },
    async sendAssign(id) { const l = mem.leads.find((x) => String(x.id) === String(id)); const a = mem.team.find((x) => x.user_id === l?.assignee_id); if (!a) throw new Error('먼저 담당자를 정해 주세요'); if (!a.phone) throw new Error(`${a.memo || '담당자'}님의 휴대폰 번호가 없어요. 관리자 계정에서 넣어 주세요`); return a.memo || showId(a.email); },
    async createAdmin(email, pw, role, memo, perms) { const t = mem.team.find((x) => x.email === email); if (t) { Object.assign(t, { role, perms, memo: memo || t.memo }); return 'existing'; } mem.team.push({ user_id: crypto.randomUUID(), email, role, memo, perms, created_at: new Date().toISOString() }); return 'created'; },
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
    async skReport() { return { checked_at: new Date(Date.now() - 95 * 60e3).toISOString(), sk_total: 35, shown: 34, added: 2, hidden: 1, held: 0, no_photo: 2, admin_deleted: 1, missing: 0, missing_ids: [] }; },
    async syncReport() { const at = new Date(Date.now() - 12 * 60e3).toISOString();
      return [{ seller_id: 'cmj10243', seller_name: '최문정', checked_at: at, encar: 64, sale: 51, skip_rent: 9, skip_new: 2, dup: 1, pending: 1, error: 0, missing: 0, sold_total: 38, missing_ids: [], pending_ids: ['41234567'], error_ids: [] },
        { seller_id: 'ehfql2005', seller_name: '조호정', checked_at: at, encar: 30, sale: 26, skip_rent: 3, skip_new: 0, dup: 1, pending: 0, error: 0, missing: 0, sold_total: 12, missing_ids: [], pending_ids: [], error_ids: [] },
        { seller_id: 'zxc9023', seller_name: '종화', checked_at: at, encar: 18, sale: 15, skip_rent: 2, skip_new: 0, dup: 0, pending: 0, error: 0, missing: 1, sold_total: 7, missing_ids: ['41299999'], pending_ids: [], error_ids: [] }]; },
    async leadsAll(since) { return demoAna().leads.filter((l) => l.created_at >= since); },
    async visits(sinceDay) { return demoAna().visits.filter((v) => v.day >= sinceDay); },
    async costs() { return demoAna().costs; },
    async saveCost(month, ad_cost) { const c = demoAna().costs.find((x) => x.month === month); if (c) c.ad_cost = ad_cost; else demoAna().costs.push({ month, ad_cost }); },
    async saveUsed(row) { if (row.id) { Object.assign(mem.used.find((u) => u.id === row.id), row); return row; } row.id = crypto.randomUUID(); row.created_at = new Date().toISOString(); mem.used.unshift(row); return row; },
    async patchUsed(id, p) { Object.assign(mem.used.find((u) => u.id === id), p); },
    async deleteUsed(id) { mem.used = mem.used.filter((u) => u.id !== id); },
    async uploadUsed(file) { return URL.createObjectURL(file); },
    async docUrls(paths) { return paths.map(() => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#EEF1F5"/><text x="300" y="200" text-anchor="middle" font-size="24" fill="#5B677A">미리보기: 견적서 사진 자리</text></svg>')); },
    async leads(since) { return mem.leads.filter((l) => l.created_at >= since); },
    async updateLead(id, p) { const l = mem.leads.find((x) => x.id === id); if (l) { if (p.status && p.status !== l.status) { l.status_at = new Date().toISOString(); l.contracted_at = ['contracted', 'delivered'].includes(p.status) ? (l.contracted_at || new Date().toISOString()) : null; } Object.assign(l, p); } },
    async settings() { return { ...mem.settings }; },
    async resend(id) { const l = mem.leads.find((x) => x.id === id); if (l) l.sms_status = 'queued'; },
    async saveSettings(p) { Object.assign(mem.settings, p); }
  };
}

/* ---------- 화면 전환 / 로그인 ---------- */
const state = { role: null, perms: [], cars: [], leads: [], settings: null, range: 'all', editing: null, pickedTheme: null, pendingImage: null };

const VIEWS = ['cars', 'used', 'leads', 'sms', 'theme', 'info', 'analytics', 'team'];
const VIEW_PERM = { cars: 'cars', used: 'used', leads: 'leads', sms: 'sms', theme: 'design', info: 'info', analytics: '_dev', team: '_dev' };
const PERM_NAME = { cars: '신차 관리', used: '중고렌트', leads: '상담 목록', leads_all: '전체 상담·배정', sms: '문자 설정', design: '사이트 디자인', info: '사이트 정보' };
const ROLE_NAME = { dev: '개발자', sales: '판매관리자' };
const can = (view) => state.role === 'dev' || state.perms.includes(VIEW_PERM[view]) || (view === 'leads' && state.perms.includes('leads_all'));
const canAssign = () => state.role === 'dev' || state.perms.includes('leads_all');
function show(view) {
  if (!can(view)) view = VIEWS.find(can);
  if (!view) return;
  $$('[data-section]').forEach((s) => s.classList.toggle('hidden', s.dataset.section !== view));
  $$('.side [data-view]').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  history.replaceState(null, '', '#' + view);
  ({ cars: loadCars, used: loadUsed, leads: loadLeads, sms: loadSms, theme: loadTheme, info: loadInfo, analytics: loadAnalytics, team: loadTeam })[view]?.().catch((e) => toast('불러오기 실패: ' + e.message));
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
  state.myName = me.memo || showId(s.user.email); state.uid = s.user.id;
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
  if (!(state.role === 'dev' || state.perms.includes('sms') || state.perms.includes('leads_all'))) { box.classList.add('hidden'); return; }  // 판매자에겐 안 보임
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
const noPhoto = (c) => c.source === 'skdirect' && !c.image_url;
async function loadCars() {
  const all = await api.cars();
  api.skReport().then((r) => renderSkRep(r, all)).catch(() => renderSkRep(null));
  state.carsDeleted = all.filter((c) => c.deleted_at).sort((a, b) => (b.deleted_at > a.deleted_at ? 1 : -1));
  state.cars = all.filter((c) => !c.deleted_at);   // 삭제된 차는 목록·순서에서 빼고 "삭제된 차"에서만
  renderCars();
}
// 누가 등록·수정했는지 한 줄
const whoLine = (c) => { const t = [c.created_by && `등록 ${c.created_by}`, c.updated_by && `수정 ${c.updated_by}`].filter(Boolean).join(' · '); return t ? `<br><small class="who">${esc(t)}</small>` : ''; };
function renderDeletedCars(rows) {
  const list = state.carsDeleted || [];
  $('#carCount').textContent = `삭제된 차 ${list.length}대`;
  $('#carMove').classList.add('hidden');
  rows.innerHTML = list.length ? list.map((c) => `<tr class="off"><td></td><td></td>
    <td>${c.image_url ? `<img class="thumb" src="${esc(c.image_url)}" alt="">` : '<span class="thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px">사진 없음</span>'}</td>
    <td><b>${esc(c.brand)} ${esc(c.name)}</b>${whoLine(c)}<br><small class="del-who">삭제 ${esc(c.deleted_by || '알 수 없음')} · ${fmtTime(c.deleted_at)}</small></td>
    <td>${esc(c.category)}</td><td class="price">월 ${won(c.monthly_price)}원</td><td>${c.source === 'skdirect' ? '<small class="muted">SK 연동</small>' : '-'}</td><td></td>
    <td><button class="btn btn-sm btn-accent" type="button" data-restore="${esc(c.id)}">되살리기</button></td></tr>`).join('')
    : '<tr><td colspan="9" class="muted" style="padding:40px;text-align:center">삭제된 차가 없어요.</td></tr>';
}
function renderCars() {
  const rows = $('#carRows');
  const mode = $('#carShow').value;
  const np = state.cars.filter(noPhoto).length;
  const pill = $('#noPhotoPill'); pill.classList.toggle('hidden', !np); pill.textContent = `사진 없는 차 ${np}대`;
  const opt = $('#carShow').querySelector('option[value="deleted"]'); if (opt) opt.textContent = `삭제된 차${state.carsDeleted?.length ? ` (${state.carsDeleted.length})` : ''}`;
  if (mode === 'deleted') return renderDeletedCars(rows);
  const shown = state.cars.map((c, i) => [c, i]).filter(([c]) => mode === 'all' || (mode === 'manual' && c.source !== 'skdirect') || (mode === 'sk' && c.source === 'skdirect') || (mode === 'nophoto' && noPhoto(c)));
  $('#carCount').textContent = `${shown.length}대` + (mode !== 'all' ? ` / 전체 ${state.cars.length}대` : '');
  if (!state.carSel) state.carSel = new Set();
  for (const id of [...state.carSel]) if (!state.cars.some((c) => c.id === id)) state.carSel.delete(id);
  paintCarMove(shown);
  if (!state.cars.length) { rows.innerHTML = '<tr><td colspan="9" class="muted" style="padding:40px;text-align:center">등록된 차량이 없습니다. 오른쪽 위 [＋ 차량 등록]을 눌러 주세요.</td></tr>'; return; }
  if (!shown.length) { rows.innerHTML = '<tr><td colspan="9" class="muted" style="padding:40px;text-align:center">해당하는 차량이 없어요.</td></tr>'; return; }
  const canMove = mode === 'all';
  rows.innerHTML = shown.map(([c, i]) => `
    <tr data-id="${esc(c.id)}" class="${c.visible ? '' : 'off'}${state.carSel.has(c.id) ? ' sel' : ''}">
      <td><input type="checkbox" data-sel="${esc(c.id)}" ${state.carSel.has(c.id) ? 'checked' : ''} aria-label="${esc(c.name)} 선택"></td>
      <td style="white-space:nowrap"><span class="drag" data-drag="${esc(c.id)}" title="꾹 누른 채로 끌어서 순서 바꾸기" aria-hidden="true">⠿</span> ${canMove ? `<button class="btn btn-sm" type="button" data-up="${i}" aria-label="위로" ${i === 0 ? 'disabled' : ''}>↑</button> <button class="btn btn-sm" type="button" data-down="${i}" aria-label="아래로" ${i === state.cars.length - 1 ? 'disabled' : ''}>↓</button>` : ''}</td>
      <td>${c.image_url ? `<img class="thumb" src="${esc(c.image_url)}" alt="">` : `<span class="thumb${noPhoto(c) ? ' thumb-miss' : ''}" style="display:flex;align-items:center;justify-content:center;font-size:11px">사진 없음</span>`}</td>
      <td><b style="white-space:nowrap">${esc(c.brand)} ${esc(c.name)}</b>${c.featured ? ' <span class="pill p-gray">메인 배너</span>' : ''}${c.image_custom ? ' <span class="pill p-ok">내 사진</span>' : ''}${c.sk_locked ? ' <span class="pill p-skip" title="SK 자동 갱신 때 금액·조건을 덮어쓰지 않아요">🔒 잠금</span>' : ''}<br><small class="muted">${esc(c.source === 'skdirect' ? c.trim : [c.deposit_text, c.term_text, c.mileage_text].filter(Boolean).join(' · '))}</small>${whoLine(c)}</td>
      <td>${esc(c.category)}</td>
      <td class="price">월 ${won(c.monthly_price)}원</td>
      <td>${c.badge ? `<span class="pill p-skip">${esc(c.badge)}</span>` : '-'}${c.instant ? `<br><span class="pill p-bad" style="margin-top:4px">즉시출고${c.stock ? ' ' + c.stock + '대' : ''}</span>` : ''}${c.price_table?.length ? `<br><small class="muted">조건표 ${c.price_table.length}줄</small>` : ''}${c.source === 'skdirect' ? `<br><small class="muted" title="${c.sk_locked ? '잠금: 금액·조건은 직접 고친 값 그대로, 재고·노출만 6시간마다 SK에 맞춰요' : '홈서버가 6시간마다 SK 목록으로 맞춰요. 금액·조건을 고쳐서 저장하면 잠겨서 그대로 남아요'}">${c.sk_locked ? 'SK 연동 · 금액 잠금' : 'SK 연동 · 자동 갱신'}</small>` : ''}</td>
      <td><button class="sw" type="button" role="switch" aria-checked="${c.visible}" aria-label="${esc(c.name)} 홈페이지 노출" data-vis="${esc(c.id)}"></button></td>
      <td><div style="display:flex;flex-direction:column;gap:6px"><button class="btn btn-sm${noPhoto(c) ? ' btn-accent' : ''}" type="button" data-edit="${esc(c.id)}">${noPhoto(c) ? '사진 넣기' : '수정'}</button> <button class="btn btn-sm btn-danger" type="button" data-del="${esc(c.id)}">삭제</button></div></td>
    </tr>`).join('');
}
function paintCarMove(shown) {
  const n = state.carSel.size;
  $('#carMove').classList.toggle('hidden', !n);
  $('#carSelCnt').textContent = `${n}대 선택`;
  const all = $('#carSelAll'); const vis = (shown || []).map(([c]) => c.id);
  all.checked = vis.length > 0 && vis.every((id) => state.carSel.has(id));
  all.indeterminate = !all.checked && vis.some((id) => state.carSel.has(id));
}
// 순서를 10, 20, 30… 으로 다시 매기고 바뀐 차만 저장
async function saveOrder(list) {
  await Promise.all(list.map((c, k) => (c.sort !== (k + 1) * 10 ? api.patchCar(c.id, { sort: (k + 1) * 10 }) : null)));
}
$('#carRows').addEventListener('change', (e) => {
  const b = e.target.closest('[data-sel]'); if (!b) return;
  b.checked ? state.carSel.add(b.dataset.sel) : state.carSel.delete(b.dataset.sel);
  b.closest('tr').classList.toggle('sel', b.checked);
  const mode = $('#carShow').value;
  paintCarMove(state.cars.map((c, i) => [c, i]).filter(([c]) => mode === 'all' || (mode === 'manual' && c.source !== 'skdirect') || (mode === 'sk' && c.source === 'skdirect') || (mode === 'nophoto' && noPhoto(c))));
});
$('#carSelAll').addEventListener('change', (e) => {
  const mode = $('#carShow').value;
  state.cars.filter((c) => mode === 'all' || (mode === 'manual' && c.source !== 'skdirect') || (mode === 'sk' && c.source === 'skdirect') || (mode === 'nophoto' && noPhoto(c)))
    .forEach((c) => (e.target.checked ? state.carSel.add(c.id) : state.carSel.delete(c.id)));
  renderCars();
});
/* 꾹 누른 채로 끌어서 순서 바꾸기 (마우스·손가락 모두). 체크한 차를 끌면 체크한 차 전부가 같이 움직임.
   누르는 순간 줄이 들려 올라가고, 끄는 동안 줄이 실제로 자리를 옮겨 다니며, 손가락 옆에 "이동 중" 표시가 따라다님 */
(() => {
  let drag = null;
  const tbody = $('#carRows');
  const rowsNow = () => [...tbody.querySelectorAll('tr[data-id]')];
  const rowAt = (y) => rowsNow().find((tr) => { const r = tr.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
  tbody.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-drag]'); if (!h) return;
    e.preventDefault();
    const id = h.dataset.drag;
    const ids = state.carSel.has(id) && state.carSel.size > 1 ? state.cars.filter((c) => state.carSel.has(c.id)).map((c) => c.id) : [id];
    const trs = ids.map((x) => tbody.querySelector(`tr[data-id="${CSS.escape(x)}"]`)).filter(Boolean);
    const first = state.cars.find((c) => c.id === ids[0]);
    const tag = document.createElement('div');
    tag.className = 'drag-tag';
    tag.innerHTML = `<span>↕</span> <b>${esc(brandName(first.brand))} ${esc(first.name)}</b>${ids.length > 1 ? ` 외 ${ids.length - 1}대` : ''} <small>놓을 곳까지 끌어 주세요</small>`;
    document.body.appendChild(tag);
    drag = { ids, trs, target: null, after: false, pid: e.pointerId, tag, moved: false };
    h.setPointerCapture(e.pointerId);
    trs.forEach((tr) => tr.classList.add('dragging'));
    document.body.classList.add('is-dragging');
    place(e);
  });
  function place(e) { drag.tag.style.transform = `translate(${e.clientX + 16}px, ${e.clientY - 18}px)`; }
  tbody.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    place(e);
    if (e.clientY < 70) window.scrollBy(0, -14); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 14);
    const tr = rowAt(e.clientY);
    if (!tr || drag.ids.includes(tr.dataset.id)) return;
    const r = tr.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2;
    // 들고 있는 줄들을 실제로 그 자리로 옮겨서 보여줌
    if (after) tr.after(...drag.trs); else tr.before(...drag.trs);
    drag.target = tr.dataset.id; drag.after = after; drag.moved = true;
  });
  const end = async (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; drag = null; d.tag.remove(); document.body.classList.remove('is-dragging');
    d.trs.forEach((tr) => { tr.classList.remove('dragging'); tr.classList.add('just-moved'); });
    if (!d.moved || !d.target || e.type === 'pointercancel') { renderCars(); return; }
    const moving = state.cars.filter((c) => d.ids.includes(c.id));
    const rest = state.cars.filter((c) => !d.ids.includes(c.id));
    const at = rest.findIndex((c) => c.id === d.target) + (d.after ? 1 : 0);
    const list = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    if (list.every((c, k) => c.id === state.cars[k].id)) { renderCars(); return; }
    try {
      await saveOrder(list); toast(moving.length > 1 ? `${moving.length}대 순서를 바꿨어요` : '순서를 바꿨어요'); state.carSel.clear(); await loadCars();
      d.ids.forEach((x) => { const tr = tbody.querySelector(`tr[data-id="${CSS.escape(x)}"]`); if (tr) { tr.classList.add('just-moved'); setTimeout(() => tr.classList.remove('just-moved'), 1400); } });
    } catch (err) { toast('저장 실패: ' + err.message); renderCars(); }
  };
  tbody.addEventListener('pointerup', end);
  tbody.addEventListener('pointercancel', end);
})();
$('#carMove').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-move]'); if (!b) return;
  if (b.dataset.move === 'clear') { state.carSel.clear(); return renderCars(); }
  const picked = state.cars.filter((c) => state.carSel.has(c.id)); // 지금 순서 그대로 묶어서 이동
  const rest = state.cars.filter((c) => !state.carSel.has(c.id));
  try {
    await saveOrder(b.dataset.move === 'top' ? [...picked, ...rest] : [...rest, ...picked]);
    toast(`${picked.length}대를 맨 ${b.dataset.move === 'top' ? '위' : '아래'}로 옮겼어요`);
    state.carSel.clear(); await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
});
$('#carShow').addEventListener('change', renderCars);
$('#noPhotoPill').addEventListener('click', () => { $('#carShow').value = 'nophoto'; renderCars(); });
$('#noPhotoPill').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#carShow').value = 'nophoto'; renderCars(); } });

$('#carRows').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  try {
    if (t.dataset.vis) { const c = state.cars.find((x) => x.id === t.dataset.vis); await api.patchCar(c.id, { visible: !c.visible }); toast(c.visible ? '홈페이지에서 숨겼습니다' : '홈페이지에 노출합니다'); }
    else if (t.dataset.edit) { return openEditor(state.cars.find((x) => x.id === t.dataset.edit)); }
    else if (t.dataset.del) { const c = state.cars.find((x) => x.id === t.dataset.del); if (!confirm(`${c.name}을(를) 삭제할까요?\n홈페이지에서 빠지고, 보기 → "삭제된 차"에 누가 지웠는지와 함께 보관돼요. 판매만 잠시 멈추려면 '노출'을 끄세요.`)) return; await api.deleteCar(c.id); toast('삭제했어요. 보기 → 삭제된 차에서 되살릴 수 있어요'); }
    else if (t.dataset.restore) { const c = (state.carsDeleted || []).find((x) => x.id === t.dataset.restore); await api.patchCar(c.id, { deleted_at: null, deleted_by: '' }); toast(`${c.name}을(를) 되살렸어요. 노출을 켜면 홈페이지에 다시 나와요`); $('#carShow').value = 'all'; }
    else if (t.dataset.up || t.dataset.down) {
      const i = Number(t.dataset.up ?? t.dataset.down); const j = t.dataset.up ? i - 1 : i + 1;
      const list = [...state.cars]; [list[i], list[j]] = [list[j], list[i]];
      await saveOrder(list);
    }
    await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
});

const carForm = $('#carForm');
function openEditor(c) {
  state.editing = c || null; state.pendingImage = null;
  carForm.reset(); carForm.classList.remove('hidden');
  $('#carFormTitle').textContent = c ? `차량 수정 · ${c.name}` : '차량 등록';
  const v = c || { category: '국산', term_text: '60개월', deposit_text: '선수금 10%', mileage_text: '연 1만km', badge: '특판', body_type: 'suv', visible: true };
  for (const k of ['brand', 'name', 'trim', 'category', 'monthly_price', 'term_text', 'deposit_text', 'mileage_text', 'badge', 'body_type']) if (carForm.elements[k]) carForm.elements[k].value = v[k] ?? '';
  carForm.elements.featured.checked = !!v.featured; carForm.elements.visible.checked = v.visible !== false;
  carForm.elements.instant.checked = !!v.instant; carForm.elements.stock.value = v.stock || '';
  $('#ptbl').innerHTML = ''; (Array.isArray(v.price_table) ? v.price_table : []).forEach(ptRow);
  showPreview(v.image_url || '', /\.png($|\?)/i.test(v.image_url || '')); resetCut();
  state.pickedImage = null;
  const sk = c && c.source === 'skdirect';
  $('#skPhoto').classList.toggle('hidden', !sk);
  $('#skLock').classList.toggle('hidden', !sk);
  carForm.elements.sk_locked.checked = !!(sk && c.sk_locked);
  if (sk) {
    const cands = (c.sk_info?.images || []);
    $('#skCands').innerHTML = cands.length ? '<small class="muted">SK 사진 후보 (눌러서 고르기)</small><div>' + cands.map((u, i) => `<button type="button" class="sk-cand" data-cand="${i}" aria-label="후보 사진 ${i + 1}"><img src="${esc(u)}" alt="" onerror="this.parentNode.classList.add('bad')"></button>`).join('') + '</div>' : '<small class="muted">SK가 준 사진 후보가 없어요. 아래에서 직접 올려 주세요.</small>';
    $('#skRevert').classList.toggle('hidden', !c.image_custom);
  }
  carForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); carForm.elements.name.focus();
}
$('#newCar').addEventListener('click', () => openEditor(null));
$('#skCands').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cand]'); if (!b || b.classList.contains('bad')) return;
  state.pickedImage = state.editing.sk_info.images[Number(b.dataset.cand)]; state.pendingImage = null;
  $$('.sk-cand', $('#skCands')).forEach((x) => x.classList.toggle('on', x === b));
  showPreview(state.pickedImage, true); toast('저장을 누르면 이 사진으로 바뀌어요');
});
$('#skRevert').addEventListener('click', async () => {
  const c = state.editing; if (!c) return;
  try {
    await api.patchCar(c.id, { image_custom: false, image_url: c.sk_info?.images?.[0] || null });
    carForm.classList.add('hidden'); toast('SK 사진으로 되돌렸어요'); await loadCars();
  } catch (err) { toast('실패: ' + err.message); }
});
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
  try { state.pickedImage = null; state.pendingImage = await shrink(f); showPreview(URL.createObjectURL(state.pendingImage), f.type === 'image/png'); resetCut(); }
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
      instant: f.instant.checked, stock: Math.max(0, Math.min(999, Number(f.stock.value) || 0))
    };
    if (state.pendingImage) row.image_url = await api.upload(state.pendingImage);
    if (state.editing?.source === 'skdirect') {
      // 금액·조건을 고치면 자동으로 잠금 (다음 SK 갱신 때 덮어쓰지 않게). 체크를 직접 풀었으면 그대로 풂
      const ed = state.editing, wasLocked = !!ed.sk_locked;
      const changed = ['brand', 'name', 'trim', 'category', 'monthly_price', 'term_text', 'deposit_text', 'mileage_text', 'badge', 'body_type']
        .some((k) => String(row[k] ?? '') !== String(ed[k] ?? ''));
      row.sk_locked = f.sk_locked.checked || (!wasLocked && changed);
      if (state.pendingImage) row.image_custom = true;
      else if (state.pickedImage) { row.image_url = state.pickedImage; row.image_custom = true; }
    }
    const saved = await api.saveCar(row);
    carForm.classList.add('hidden'); toast('저장했습니다. 홈페이지에 바로 반영돼요'); await loadCars();
  } catch (err) { toast('저장 실패: ' + err.message); }
  finally { btn.disabled = false; }
});

/* ---------- 상담 목록 ---------- */
/* ---------- 셀프 견적 조건표 ---------- */
function ptRow(r = {}) {
  const d = document.createElement('div'); d.className = 'ptrow';
  d.innerHTML = `<input list="ptTerms" placeholder="60개월" aria-label="계약 기간" value="${esc(r.term || '')}"><input list="ptDeps" placeholder="선수금 10%" aria-label="선수금·보증금" value="${esc(r.deposit || '')}"><input list="ptMiles" placeholder="연 1만km" aria-label="연 주행거리" value="${esc(r.mileage || '')}"><input inputmode="numeric" placeholder="월 납입금(원)" aria-label="월 납입금" value="${r.monthly ? won(r.monthly) : ''}"><button class="btn btn-sm btn-danger" type="button" aria-label="이 조건 빼기">✕</button>`;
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
  const txt = prompt('엑셀에서 4칸(기간 · 선수금 · 주행거리 · 월 납입금)을 줄째 복사해서 붙여넣으세요.\n예) 60개월\t선수금 10%\t연 1만km\t450000');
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
  const [leads, staff] = await Promise.all([api.leads(rangeStart('all').toISOString()), api.staff ? api.staff() : null]);
  state.leads = leads; state.staff = staff;
  if (canAssign()) await refreshAssignSettings(); else renderAssignPanel();
  const t0 = kstDayStart().toISOString(), w0 = rangeStart('week').toISOString(), m0 = rangeStart('month').toISOString();
  const real = state.leads.filter((l) => l.sms_status !== 'blocked_ip');
  const n = (since) => real.filter((l) => l.created_at >= since).length;
  const blocked = state.leads.filter((l) => l.created_at >= t0 && ['blocked_ip', 'skipped_dup'].includes(l.sms_status)).length;
  $('#kpis').innerHTML = [['오늘 신청', n(t0)], ['최근 7일', n(w0)], ['이번 달', n(m0)], ['오늘 막힌 신청 (중복·과다)', blocked]].map(([k, v]) => `<div class="kpi"><small>${k}</small><b>${v}건</b></div>`).join('');
  renderLeads();
}
const STATUS = { new: '신규', consulting: '상담중', contracted: '계약', delivered: '출고', canceled: '취소' };
state.statusFilter = '';
const SRC_NAME = { naver_ad: '네이버 광고', naver: '네이버 검색', google: '구글', daum: '다음', kakao: '카카오', instagram: '인스타그램', youtube: '유튜브', direct: '직접 방문', other: '기타' };
const KIND = { quote: ['상담', ''], self: ['셀프견적', 'k-self'], verify: ['견적검증', 'k-verify'], used: ['중고렌트', 'k-used'] };
function leadDetail(l) {
  const d = l.detail || {};
  if (l.kind === 'self') return [d.term, d.deposit, d.mileage, d.monthly ? `월 ${won(d.monthly)}원` : ''].filter(Boolean).join(' · ');
  if (!l.kind || l.kind === 'quote') return [d.term, d.deposit, d.mileage].filter(Boolean).join(' · ');
  return '';
}
state.leadPage = 1; state.leadPer = 20;
// 기간 · 담당자 · 진행 상태(탭)를 모두 건 목록 (화면·엑셀 공통)
function leadFiltered() {
  const since = rangeStart(state.range).toISOString(), af = state.asgFilter || '';
  const byAsg = state.leads.filter((l) => l.created_at >= since && (!af || (af === '_none' ? !l.assignee_id && !l.assignee : l.assignee_id === af)));
  return { byAsg, list: byAsg.filter((l) => !state.statusFilter || (l.status || 'new') === state.statusFilter) };
}
function renderLeads() {
  const since = rangeStart(state.range).toISOString();
  const af = state.asgFilter || '';
  const { byAsg, list: all } = leadFiltered();
  // 진행 상태 탭 (건수는 기간·담당자 기준)
  const tabs = [['', '전체'], ...Object.entries(STATUS)];
  $('#leadTabs').innerHTML = tabs.map(([k, v]) => { const n = k ? byAsg.filter((l) => (l.status || 'new') === k).length : byAsg.length;
    return `<button type="button" role="tab" class="lt lt-${k || 'all'}" data-lst="${k}" aria-selected="${state.statusFilter === k}">${v} <span>${n}</span></button>`; }).join('');
  // 페이지 나누기
  const pages = Math.max(1, Math.ceil(all.length / state.leadPer));
  if (state.leadPage > pages) state.leadPage = pages;
  const from = (state.leadPage - 1) * state.leadPer;
  const list = all.slice(from, from + state.leadPer);
  paintPager(all.length, pages, from, list.length);
  const names = new Set(state.leads.map((l) => l.assignee).filter(Boolean)); if (state.myName) names.add(state.myName);
  $('#assigneeList').innerHTML = [...names].map((n) => `<option value="${esc(n)}">`).join('');
  // 담당자 고르기: 기간·진행 상태 기준으로 사람별 건수 표시
  const fsel = $('#leadAsgFilter');
  if (!fsel.hidden && state.staff) {
    const base = state.leads.filter((l) => l.created_at >= since && (!state.statusFilter || (l.status || 'new') === state.statusFilter));
    const cnt = (id) => base.filter((l) => (id === '_none' ? !l.assignee_id && !l.assignee : l.assignee_id === id)).length;
    fsel.innerHTML = `<option value="">담당자 전체 (${base.length})</option><option value="_none">미배정 (${cnt('_none')})</option>` + state.staff.map((p) => `<option value="${esc(p.user_id)}">${esc(p.name)} (${cnt(p.user_id)})</option>`).join('');
    fsel.value = af;
  }
  $('#leadCount').textContent = `${all.length}건`;
  $('#leadRows').innerHTML = list.length ? list.map((l) => {
    const [lab, cls] = SMS_LABEL[l.sms_status] || [l.sms_status, 'p-gray'];
    const [kn, kc] = KIND[l.kind || 'quote'] || KIND.quote;
    const det = leadDetail(l), att = l.attachments || [];
    return `<tr><td style="white-space:nowrap">${fmtTime(l.created_at)}</td><td><span class="kind ${kc}">${kn}</span></td><td><b>${esc(l.name)}</b></td>
      <td style="white-space:nowrap"><a href="tel:${esc(l.phone)}" style="font-weight:700">${esc(fmtPhone(l.phone))}</a></td>
      <td>${esc(l.customer_type)}</td><td>${esc(l.car_name)}${det ? `<br><small class="muted">${esc(det)}</small>` : ''}${att.length ? `<br><button class="btn btn-sm" type="button" data-docs="${esc(l.id)}">견적서 사진 ${att.length}장 보기</button>` : ''}</td><td class="muted">${esc(l.memo) || '-'}</td>
      <td class="lead-prog"><select class="st st-${esc(l.status || 'new')}" data-lstatus="${esc(l.id)}" aria-label="진행 상태">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${(l.status || 'new') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
        ${asgControl(l)}${l.contracted_at ? `<small class="muted">계약 ${fmtTime(l.contracted_at)}</small>` : ''}${l.updated_by ? `<small class="who">변경 ${esc(l.updated_by)}</small>` : ''}</td>
      <td><span class="pill ${cls}" ${l.sms_error ? `title="${esc(l.sms_error)}"` : ''}>${lab}</span>${l.sms_body && RESENDABLE.includes(l.sms_status) ? `<br><button class="btn btn-sm" type="button" data-resend="${esc(l.id)}" style="margin-top:4px">다시 보내기</button>` : ''}</td></tr>`;
  }).join('') : '<tr><td colspan="9" class="muted" style="padding:40px;text-align:center">이 기간에 들어온 신청이 없습니다.</td></tr>';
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
// 담당자 칸: 배정 권한이 있으면 판매자 고르기, 없으면 이름만
function asgControl(l) {
  if (canAssign() && state.staff) {
    const opts = state.staff.map((p) => `<option value="${esc(p.user_id)}" ${l.assignee_id === p.user_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    return `<select class="asg-sel" data-lasg="${esc(l.id)}" aria-label="담당자"><option value="">미배정${l.assignee && !l.assignee_id ? ` (${esc(l.assignee)})` : ''}</option>${opts}</select>` +
      (l.assignee_id && state.settings?.assign_sms === true ? `<button class="btn btn-sm asg-send" type="button" data-lsend="${esc(l.id)}">담당자에게 문자</button>` : '');
  }
  if (canAssign()) return `<input class="asg" list="assigneeList" data-lasg="${esc(l.id)}" value="${esc(l.assignee || '')}" placeholder="담당자" maxlength="20" aria-label="담당자">`;
  return `<span class="asg-name">${esc(l.assignee || '미배정')}</span>`;
}
function renderAssignPanel() {
  const box = $('#assignPanel'), fsel = $('#leadAsgFilter');
  const s = state.settings || {};
  const staff = state.staff || [];
  fsel.hidden = !canAssign();
  fsel.innerHTML = '<option value="">담당자 전체</option><option value="_none">미배정</option>' + staff.map((p) => `<option value="${esc(p.user_id)}">${esc(p.name)}</option>`).join('');
  fsel.value = state.asgFilter || '';
  if (!canAssign() || !state.staff) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const pool = staff.filter((p) => p.assign_on);
  $('#assignInfo').innerHTML = pool.length
    ? `배정 순서: ${pool.map((p, i) => `${i + 1}. ${esc(p.name)}${p.has_phone || s.assign_sms !== true ? '' : ' <span class="bad-num">(휴대폰 없음)</span>'}`).join(' → ')}${state.role === 'dev' ? ' · <a href="#team" data-go-team>순서·대상 바꾸기</a>' : ''}`
    : `배정 대상 판매자가 없어요.${state.role === 'dev' ? ' <a href="#team" data-go-team>관리자 계정</a>에서 "배정 대상"을 체크해 주세요.' : ' 개발자에게 요청해 주세요.'}`;
}
async function refreshAssignSettings() {
  try { state.settings = await api.settings(); } catch { /* */ }
  const s = state.settings || {};
  $('#autoAssign').checked = !!s.auto_assign; $('#assignSms').checked = s.assign_sms === true;
  $('#autoAssign').disabled = $('#assignSms').disabled = !('auto_assign' in s);
  renderAssignPanel();
}
$('#assignPanel').addEventListener('click', (e) => { if (e.target.closest('[data-go-team]')) { e.preventDefault(); show('team'); } });
$('#assignSave').addEventListener('click', async () => {
  if (!('auto_assign' in (state.settings || {}))) return toast('Supabase에서 supabase/018_assign.sql을 먼저 실행해 주세요');
  const patch = { auto_assign: $('#autoAssign').checked, assign_sms: $('#assignSms').checked };
  if (patch.auto_assign && !(state.staff || []).some((p) => p.assign_on)) toast('배정 대상 판매자가 없어서 자동 배정이 되지 않아요');
  try { await api.saveSettings(patch); Object.assign(state.settings, patch); toast(`자동 배정 ${patch.auto_assign ? '켜짐' : '꺼짐'} · 담당자 문자 ${patch.assign_sms ? '켜짐' : '꺼짐'}`); renderLeads(); }
  catch (err) { toast('저장 실패: ' + err.message); }
});
$('#leadAsgFilter').addEventListener('change', (e) => { state.asgFilter = e.target.value; state.leadPage = 1; renderLeads(); });

// 진행 상태·담당자 바꾸면 바로 저장 (계약으로 바꾸면 계약일이 자동으로 찍힘)
$('#leadRows').addEventListener('change', async (e) => {
  const st = e.target.closest('[data-lstatus]'), as = e.target.closest('[data-lasg]');
  const id = (st || as)?.dataset.lstatus || (st || as)?.dataset.lasg; if (!id) return;
  const l = state.leads.find((x) => String(x.id) === id); if (!l) return;
  const patch = st ? { status: st.value } : as.tagName === 'SELECT' ? { assignee_id: as.value || null } : { assignee: as.value.trim() || null };
  if (as && as.tagName === 'SELECT') {
    const who = (state.staff || []).find((p) => p.user_id === as.value);
    const auto = state.settings?.assign_sms === true && state.settings?.sms_enabled !== false;
    if (!confirm(who ? `이 상담을 ${who.name}님에게 배정할까요?${auto && who.has_phone ? '\n(담당자에게 문자가 자동으로 가요)' : '\n(문자는 안 가요. 담당자가 본인 아이디로 들어오면 보여요)'}` : '배정을 해제할까요?')) { renderLeads(); return; }
  }
  try {
    await api.updateLead(id, patch); Object.assign(l, patch);
    if (st) { const fresh = (await api.leads(l.created_at)).find((x) => String(x.id) === id); if (fresh) Object.assign(l, fresh); }
    renderLeads(); toast(st ? `진행 상태: ${STATUS[patch.status]}` : '담당자를 저장했습니다');
    if (!st && 'assignee_id' in patch) { const fresh = (await api.leads(l.created_at)).find((x) => String(x.id) === id); if (fresh) { Object.assign(l, fresh); renderLeads(); } }
  } catch (err) { toast('저장 실패: ' + err.message); renderLeads(); }
});
$('#leadRows').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-lsend]'); if (!b) return;
  const l = state.leads.find((x) => String(x.id) === b.dataset.lsend); if (!l) return;
  const who = (state.staff || []).find((p) => p.user_id === l.assignee_id);
  if (!confirm(`${who ? who.name : '담당자'}님 휴대폰으로 이 상담(${l.name}, ${l.car_name || '차종 미정'})을 문자로 보낼까요?`)) return;
  b.disabled = true;
  try { const name = await api.sendAssign(l.id); toast(`${name || '담당자'}님에게 문자를 보냈어요. 몇 초 안에 도착해요`); }
  catch (err) { toast('보내지 못했어요: ' + err.message + (/function|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/023_admin_create.sql을 먼저 실행해 주세요' : '')); }
  finally { b.disabled = false; }
});
function paintPager(total, pages, from, n) {
  const p = state.leadPage, box = $('#leadPager');
  if (!total) { box.innerHTML = ''; return; }
  const nums = []; const lo = Math.max(1, p - 2), hi = Math.min(pages, lo + 4);
  for (let i = Math.max(1, hi - 4); i <= hi; i++) nums.push(i);
  const btn = (pg, label, dis, cur) => `<button type="button" class="pg${cur ? ' cur' : ''}" data-pg="${pg}" ${dis ? 'disabled' : ''} ${cur ? 'aria-current="page"' : ''}>${label}</button>`;
  box.innerHTML = `<span class="muted">${won(total)}건 중 ${from + 1}–${from + n}</span>
    <span class="pg-nums">${btn(1, '«', p === 1)}${btn(p - 1, '‹', p === 1)}${nums.map((i) => btn(i, i, false, i === p)).join('')}${btn(p + 1, '›', p === pages)}${btn(pages, '»', p === pages)}</span>
    <label class="muted">한 페이지 <select id="leadPer">${[20, 50, 100].map((k) => `<option ${k === state.leadPer ? 'selected' : ''}>${k}</option>`).join('')}</select>건</label>`;
}
$('#leadPager').addEventListener('click', (e) => { const b = e.target.closest('[data-pg]'); if (!b || b.disabled) return; state.leadPage = Number(b.dataset.pg); renderLeads(); $('#leadTabs').scrollIntoView({ block: 'nearest' }); });
$('#leadPager').addEventListener('change', (e) => { if (e.target.id !== 'leadPer') return; state.leadPer = Number(e.target.value); state.leadPage = 1; renderLeads(); });
$('#leadTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-lst]'); if (!b) return; state.statusFilter = b.dataset.lst; state.leadPage = 1; renderLeads(); });
$('#leadFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-range]'); if (!b) return;
  state.range = b.dataset.range; state.leadPage = 1; $$('#leadFilters button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); renderLeads();
});
$('#csv').addEventListener('click', () => {
  // 화면에 건 조건(기간·담당자·진행 상태) 그대로, 페이지와 상관없이 전부
  const { list } = leadFiltered();
  if (!list.length) return toast('받을 상담이 없어요. 조건을 바꿔 보세요');
  const rows = [['신청시각', '종류', '이름', '연락처', '구분', '희망차종', '조건', '문의내용', '진행', '담당', '계약일', '유입', '키워드', '문자']].concat(
    list.map((l) => [fmtTime(l.created_at), (KIND[l.kind || 'quote'] || KIND.quote)[0], l.name, fmtPhone(l.phone), l.customer_type, l.car_name, leadDetail(l), l.memo, STATUS[l.status || 'new'], l.assignee, l.contracted_at ? fmtTime(l.contracted_at) : '', SRC_NAME[l.source] || l.source || '', l.keyword || '', (SMS_LABEL[l.sms_status] || [l.sms_status])[0]]));
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const rn = { all: '전체기간', today: '오늘', week: '최근7일', month: '이번달' }[state.range] || '';
  const sel = $('#leadAsgFilter'); const who = state.asgFilter ? (sel.selectedOptions[0]?.textContent || '').replace(/\s*\(\d+\)$/, '') : '';
  const parts = ['상담목록', rn, who, state.statusFilter ? STATUS[state.statusFilter] : '', new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10)].filter(Boolean);
  a.download = parts.join('_').replace(/[^\p{L}\p{N} ._-]/gu, '') + '.csv'; a.click();
  toast(`${list.length}건을 엑셀(CSV)로 받았어요`);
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
  api.syncReport().then(renderSyncRep).catch(() => renderSyncRep(null));
  state.used = used; state.usedSellers = Object.fromEntries(sellers.map((x) => [x.encar_id, x]));
  // 판매자 고르기 (관리자만 보임)
  const names = {}; state.used.forEach((u) => { const s = sellerOf(u); const k = sellerKey(u); names[k] = s ? (s.seller_name ? `${s.seller_name} (${s.seller_id})` : s.seller_id) : k === 'manual' ? '직접 등록' : '판매자 미확인'; });
  const sel = $('#usedSeller');
  if (!(state.useller in names)) state.useller = '';
  sel.innerHTML = '<option value="">전체 판매자</option>' + Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([k, v]) => `<option value="${esc(k)}">${esc(v)} · ${state.used.filter((u) => sellerKey(u) === k).length}대</option>`).join('');
  sel.value = state.useller;
  const g = { sale: (u) => !u.deleted_at && u.visible && u.status === 'sale', sold: (u) => !u.deleted_at && u.visible && u.status === 'sold', hidden: (u) => !u.deleted_at && !u.visible, deleted: (u) => !!u.deleted_at };
  const bySeller = (u) => !state.useller || sellerKey(u) === state.useller;
  $$('[data-ufc]').forEach((el) => { el.textContent = state.used.filter((u) => g[el.dataset.ufc](u) && bySeller(u)).length; });
  const list = state.used.filter((u) => g[state.uf](u) && bySeller(u));
  $('#usedRows').innerHTML = list.length ? list.map((u) => `
    <tr class="${u.visible ? '' : 'off'}">
      <td>${u.photos?.[0] ? `<img class="thumb" src="${esc(u.photos[0])}" alt="">` : '<span class="thumb" style="display:flex;align-items:center;justify-content:center;font-size:11px;color:#8A94A3">사진 없음</span>'}</td>
      <td><b>${esc(u.title)}</b><br><small class="muted">${esc([ymText(u.year_month), u.mileage != null ? won(u.mileage) + 'km' : '', u.fuel, u.photos?.length ? `사진 ${u.photos.length}장` : ''].filter(Boolean).join(' · '))}</small>${u.encar_url ? `<br><a class="muted" style="font-size:12px" href="${esc(u.encar_url)}" target="_blank" rel="noopener">엔카 ↗</a>` : ''}${u.encar_id ? ' <span class="pill p-gray">자동</span>' : ''}${sellerOf(u) ? `<br><small class="seller-tag">판매자 ${esc(sellerOf(u).seller_name || sellerOf(u).seller_id)}${sellerOf(u).seller_name ? ` · ${esc(sellerOf(u).seller_id)}` : ''}</small>` : ''}${whoLine(u)}${u.deleted_at ? `<br><small class="del-who">삭제 ${esc(u.deleted_by || '알 수 없음')} · ${fmtTime(u.deleted_at)}</small>` : ''}</td>
      <td class="price">${u.monthly_fee ? `월 ${won(u.monthly_fee)}만원` : '-'}</td>
      <td>${u.residual_month ? u.residual_month + '개월' : '-'}</td>
      <td>${u.status === 'sold' ? `<span class="pill p-bad">판매완료</span>${u.sold_at ? `<br><small class="muted">${fmtTime(u.sold_at)}</small>` : ''}` : '<span class="pill p-ok">판매중</span>'}</td>
      <td><button class="sw" type="button" role="switch" aria-checked="${u.visible}" aria-label="${esc(u.title)} 홈페이지 노출" data-uvis="${esc(u.id)}"></button></td>
      <td>${u.deleted_at ? `<button class="btn btn-sm btn-accent" type="button" data-urestore="${esc(u.id)}">되살리기</button>` : `<div style="display:flex;flex-direction:column;gap:6px"><button class="btn btn-sm" type="button" data-uedit="${esc(u.id)}">수정</button><button class="btn btn-sm" type="button" data-ustat="${esc(u.id)}">${u.status === 'sold' ? '판매중으로' : '판매완료로'}</button><button class="btn btn-sm btn-danger" type="button" data-udel="${esc(u.id)}">삭제</button></div>`}</td>
    </tr>`).join('') : `<tr><td colspan="7" class="muted" style="padding:40px;text-align:center">${{ sale: '판매중인 매물이 없어요. 엔카 수집기 연결 후 새 매물이 자동으로 올라와요.', sold: '판매완료된 매물이 없어요.', hidden: '숨긴 매물이 없어요.', deleted: '삭제된 매물이 없어요.' }[state.uf]}</td></tr>`;
}
$('#usedSeller').addEventListener('change', (e) => { state.useller = e.target.value; loadUsed().catch((err) => toast(err.message)); });
$('#usedFilters').addEventListener('click', (e) => {
  const b = e.target.closest('[data-uf]'); if (!b) return;
  state.uf = b.dataset.uf; $$('#usedFilters button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); loadUsed().catch((err) => toast(err.message));
});
$('#usedRows').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  const u = state.used.find((x) => x.id === (t.dataset.uvis || t.dataset.uedit || t.dataset.ustat || t.dataset.udel || t.dataset.urestore));
  if (!u) return;
  try {
    if (t.dataset.urestore) { await api.patchUsed(u.id, { deleted_at: null, deleted_by: '' }); toast('되살렸어요. 숨김 탭에서 노출을 켜면 홈페이지에 다시 나와요'); return loadUsed(); }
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
const THEME_NAME = { blue: '블루', ice: '아이스 라이트', charcoal: '차콜', mono: '모노', midnight: '다크', red: 'SK 레드', skw: 'SK 화이트', skg: 'SK 윙' };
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
const dbHint = (err) => /video_main_list/i.test(err.message) ? ' — Supabase에서 supabase/004_video_slides.sql을 먼저 실행해 주세요' : /video_/i.test(err.message) ? ' — Supabase에서 supabase/003_videos.sql을 먼저 실행해 주세요' : /check constraint|column .* does not exist|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/019_theme_sk.sql을 먼저 실행해 주세요' : '';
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
  state.teamRows = rows;
  $('#teamRows').innerHTML = rows.map((a) => {
    const dev = (a.role || 'dev') === 'dev';
    return `<tr data-uid="${esc(a.user_id)}">
    <td>${esc(showId(a.email) || a.user_id)}<br><small class="muted">${esc(a.memo || '')}</small></td>
    <td><span class="pill ${dev ? 'p-ok' : 'p-gray'}">${ROLE_NAME[a.role || 'dev']}</span></td>
    <td><div class="perms">${dev ? '<span class="muted" style="font-size:13px">모든 메뉴 + 관리자 계정</span>' : permBoxes(a.perms || ['cars', 'leads'])}</div></td>
    <td class="staff-cell"><label class="chk"><input type="checkbox" data-st-on ${a.assign_on ? 'checked' : ''}>배정 대상</label>
      <input data-st-phone inputmode="tel" maxlength="13" placeholder="휴대폰 (배정 문자)" value="${esc(fmtPhone(a.phone || ''))}">
      <label class="st-ord">순서 <input data-st-order type="number" min="1" max="999" value="${esc(a.assign_order ?? 100)}"></label></td>
    <td>${dev ? '' : `<button class="btn btn-sm btn-danger" type="button" data-unassign="${esc(a.user_id)}" data-email="${esc(showId(a.email))}">해제</button>`}</td></tr>`;
  }).join('') || '<tr><td colspan="5" class="muted">등록된 관리자가 없어요</td></tr>';
  markTeam();
}
// 여러 명을 고친 뒤 [전체 저장] 한 번으로 저장
function markTeam() {
  const n = $$('#teamRows tr.dirty').length;
  $('#teamDirty').textContent = n ? `${n}명 바뀜 · 아직 저장 안 됨` : '바뀐 내용이 없어요';
  $('#teamSaveAll').disabled = !n;
}
$('#teamRows').addEventListener('input', (e) => { const tr = e.target.closest('tr[data-uid]'); if (tr) { tr.classList.add('dirty'); markTeam(); } });
$('#teamRows').addEventListener('change', (e) => { const tr = e.target.closest('tr[data-uid]'); if (tr) { tr.classList.add('dirty'); markTeam(); } });
$('#teamSaveAll').addEventListener('click', async () => {
  const trs = $$('#teamRows tr.dirty');
  for (const tr of trs) {
    const phone = $('[data-st-phone]', tr).value.replace(/[^0-9]/g, '');
    if (phone && !/^0\d{8,10}$/.test(phone)) { $('[data-st-phone]', tr).focus(); return toast('휴대폰 번호를 확인해 주세요'); }
  }
  const btn = $('#teamSaveAll'); btn.disabled = true; btn.textContent = '저장 중…';
  let ok = 0, noPhone = 0;
  try {
    for (const tr of trs) {
      const perms = $$('.perms input:checked', tr).map((i) => i.value);
      const phone = $('[data-st-phone]', tr).value.replace(/[^0-9]/g, ''), on = $('[data-st-on]', tr).checked, order = Math.max(1, Math.round(Number($('[data-st-order]', tr).value) || 100));
      if (on && !phone) noPhone++;
      if ($('.perms input', tr)) await api.setPerms(tr.dataset.uid, perms);
      try { await api.setStaff(tr.dataset.uid, phone, on, order); }
      catch (err) { if (/function|schema cache/i.test(err.message)) throw new Error('상담 배정은 Supabase에서 supabase/018_assign.sql을 먼저 실행해 주세요'); throw err; }
      tr.classList.remove('dirty'); ok++;
    }
    toast(`${ok}명 저장했어요. 권한은 각자 다시 로그인하면 적용돼요` + (noPhone ? ` (휴대폰 없는 ${noPhone}명은 배정 문자가 안 가요)` : ''));
    await loadTeam();
  } catch (err) { toast(`${ok}명 저장 후 실패: ` + err.message); markTeam(); }
  finally { btn.textContent = '전체 저장'; }
});

$('#newPerms').innerHTML = permBoxes(['cars', 'leads']);
teamForm.elements.role.addEventListener('change', (e) => { $$('#newPerms input').forEach((i) => { i.disabled = e.target.value === 'dev'; }); });
$('#teamRows').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-unassign]'); if (!b) return;
  if (!confirm(`${b.dataset.email || '이 계정'}의 관리자 권한을 해제할까요? (계정 자체는 Supabase에 남아요)`)) return;
  try { await api.unassign(b.dataset.unassign); toast('해제했습니다'); await loadTeam(); } catch (err) { toast('해제 실패: ' + err.message); }
});
$('#teamAdd').addEventListener('click', () => { teamForm.reset(); $('#newPerms').innerHTML = permBoxes(['cars', 'leads']); $('#teamDlg').showModal(); teamForm.elements.email.focus(); });
$('#teamCancel').addEventListener('click', () => $('#teamDlg').close());
teamForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = teamForm.elements;
  const id = f.email.value.trim();
  if (!/^[A-Za-z0-9._-]+(@[A-Za-z0-9.-]+)?$/.test(id)) return toast('아이디는 영문·숫자로 넣어 주세요');
  const exists = state.teamRows?.some((a) => showId(a.email) === id.toLowerCase() || a.email === id.toLowerCase());
  if (!exists) {
    if (f.pw.value !== f.pw2.value) return toast('두 비밀번호가 달라요');
    if (f.pw.value.length < 8 || !/[A-Za-z]/.test(f.pw.value) || !/[0-9]/.test(f.pw.value)) return toast('비밀번호는 8자 이상, 영문과 숫자를 섞어 주세요');
  }
  const btn = $('button[type="submit"]', teamForm); btn.disabled = true;
  try {
    const r = await api.createAdmin(toLogin(id), f.pw.value, f.role.value, f.memo.value.trim(), $$('#newPerms input:checked').map((i) => i.value));
    toast(r === 'existing' ? `${id}: 이미 있는 계정이라 권한·이름만 맞췄어요 (비밀번호는 그대로)` : `${id} 계정을 만들었어요. 이 아이디와 비밀번호로 /admin에 로그인하면 돼요`);
    $('#teamDlg').close(); await loadTeam();
  } catch (err) { toast('추가 실패: ' + err.message + (/function|schema cache/i.test(err.message) ? ' — Supabase에서 supabase/023_admin_create.sql을 먼저 실행해 주세요' : '')); }
  finally { btn.disabled = false; }
});

boot().catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<p class="demo">관리자 화면을 여는 중 오류: ${esc(e.message)}</p>`); });

// 미리보기 모드용 예시 분석 데이터 (실제 사이트에서는 쓰지 않음)
let _demoAna = null;
function demoAna() {
  if (_demoAna) return _demoAna;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (arr, w) => { let x = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < arr.length; i++) { x -= w[i]; if (x < 0) return arr[i]; } return arr.at(-1); };
  const cars = ['KIA 쏘렌토 하이브리드', 'HYUNDAI 그랜저', 'KIA 카니발', 'GENESIS GV70', 'HYUNDAI 투싼', 'TESLA 모델Y', 'BMW 520i', 'KIA EV6', 'KIA 레이'];
  const price = { 'KIA 쏘렌토 하이브리드': 450000, 'HYUNDAI 그랜저': 520000, 'KIA 카니발': 610000, 'GENESIS GV70': 740000, 'HYUNDAI 투싼': 390000, 'TESLA 모델Y': 480000, 'BMW 520i': 690000, 'KIA EV6': 470000, 'KIA 레이': 260000 };
  const src = ['naver_ad', 'naver', 'direct', 'instagram', 'google', 'kakao'], kws = ['쏘렌토 장기렌트', '신차 장기렌트', '카니발 장기렌트', 'SK렌터카 장기렌트', '장기렌트 저렴한곳', '그랜저 렌트'];
  const staff = ['조호정', '이동우', '김선영', ''];
  const leads = [], now = Date.now();
  for (let i = 0; i < 170; i++) {
    const daysAgo = Math.floor(rnd() * 75), hour = pick([9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 1], [3, 5, 6, 4, 5, 6, 5, 5, 6, 6, 7, 9, 10, 8, 4, 1]);
    const d = new Date(now - daysAgo * 24 * HOUR); d.setUTCHours(hour - 9, Math.floor(rnd() * 60));
    if (d > now) d.setUTCDate(d.getUTCDate() - 1);
    const car = pick(cars, [9, 7, 6, 4, 5, 4, 2, 3, 2]), kind = pick(['quote', 'self', 'verify', 'used'], [6, 3, 1, 1]);
    const status = daysAgo < 2 ? pick(['new', 'consulting'], [3, 2]) : pick(['new', 'consulting', 'contracted', 'delivered', 'canceled'], [1, 4, 2, 2, 3]);
    const so = pick(src, [8, 4, 3, 2, 1, 1]);
    leads.push({ id: 'a' + i, created_at: d.toISOString(), kind, car_name: car, customer_type: pick(['개인', '개인사업자', '법인'], [6, 3, 1]), sms_status: pick(['sent', 'skipped_dup'], [12, 1]),
      status, assignee: status === 'new' ? '' : pick(staff, [4, 3, 3, 1]), contracted_at: ['contracted', 'delivered'].includes(status) ? new Date(+d + (1 + rnd() * 5) * 24 * HOUR).toISOString() : null,
      source: so, keyword: so === 'naver_ad' ? pick(kws, [5, 4, 3, 2, 2, 2]) : '', detail: kind === 'self' ? { term: pick(['60개월', '48개월', '36개월'], [6, 3, 1]), deposit: pick(['선수금 0%', '선수금 10%', '보증금 30%'], [5, 3, 2]), mileage: pick(['연 2만km', '연 3만km', '연 1만km'], [6, 2, 2]), monthly: price[car] } : null });
  }
  const visits = []; const pages = ['/', '/cars.html', '/used.html', '/self-quote.html', '/apply.html', '/instant.html', '/used-car.html', '/verify.html'];
  for (let i = 0; i < 75; i++) { const day = kDay(new Date(now - i * 24 * HOUR).toISOString()); src.forEach((so, si) => { const base = [70, 30, 25, 12, 8, 5][si]; pages.forEach((pth, pi) => { const v = Math.round(base * [1, .6, .35, .25, .15, .2, .3, .08][pi] * (0.6 + rnd() * 0.8)); if (v) visits.push({ day, path: pth, source: so, keyword: so === 'naver_ad' ? kws[Math.floor(rnd() * kws.length)] : '', views: Math.round(v * 1.6), visitors: v }); }); }); }
  visits.push({ day: kDay(new Date().toISOString()), path: '/', source: 'naver_ad', keyword: '장기렌트 리스 차이', views: 70, visitors: 52 });
  const m0 = kDay(new Date().toISOString()).slice(0, 7), d1 = new Date(); d1.setUTCMonth(d1.getUTCMonth() - 1);
  return (_demoAna = { leads, visits, costs: [{ month: m0, ad_cost: 1200000 }, { month: kDay(d1.toISOString()).slice(0, 7), ad_cost: 950000 }] });
}

/* ======================================================================
   분석 (개발자 전용)
   - 신청: leads (봇으로 막힌 신청 제외)  - 계약: 계약일(contracted_at) 기준
   - 방문: visit_daily (하루 합계)       - 광고비: monthly_costs (직접 입력)
   ====================================================================== */
state.ar = 'month';
const KST = 9 * HOUR;
const kDay = (iso) => new Date(Date.parse(iso) + KST).toISOString().slice(0, 10);
const kDate = (iso) => new Date(Date.parse(iso) + KST);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const BRANDS = ['KIA', 'HYUNDAI', 'GENESIS', 'BMW', 'BENZ', 'MERCEDES', 'AUDI', 'TESLA', 'VOLVO', 'LEXUS', 'TOYOTA', 'PORSCHE', 'KG', 'RENAULT', 'CHEVROLET', 'MINI', '기아', '현대', '제네시스', '벤츠', '아우디', '테슬라', '볼보', '렉서스', '토요타', '포르쉐', '쉐보레', '르노', 'KGM'];
const BRAND_KO = { KIA: '기아', HYUNDAI: '현대', GENESIS: '제네시스', MERCEDES: '벤츠', BENZ: '벤츠', AUDI: '아우디', TESLA: '테슬라', VOLVO: '볼보', LEXUS: '렉서스', TOYOTA: '토요타', PORSCHE: '포르쉐', CHEVROLET: '쉐보레', RENAULT: '르노', KG: 'KGM' };
const brandName = (b) => BRAND_KO[String(b || '').toUpperCase()] || b || '';

function anaRange(key) {
  const now = new Date(Date.now() + KST); const y = now.getUTCFullYear(), m = now.getUTCMonth();
  const at = (yy, mm, dd) => new Date(Date.UTC(yy, mm, dd) - KST);
  const end = new Date(); let start, label;
  if (key === 'lastmonth') { start = at(y, m - 1, 1); const e = at(y, m, 1); return { start, end: e, label: `${y}년 ${m}월`.replace(`${y}년 0월`, `${y - 1}년 12월`), months: 1 }; }
  if (key === 'custom' && state.arFrom && state.arTo) {
    const [fy, fm, fd] = state.arFrom.split('-').map(Number), [ty, tm, td] = state.arTo.split('-').map(Number);
    return { start: at(fy, fm - 1, fd), end: at(ty, tm - 1, td + 1), label: '직접 고른 기간' };
  }
  if (key === 'd30') { start = new Date(Date.now() - 30 * 24 * HOUR); label = '최근 30일'; }
  else if (key === 'd90') { start = new Date(Date.now() - 90 * 24 * HOUR); label = '최근 90일'; }
  else if (key === 'year') { start = at(y, 0, 1); label = `${y}년`; }
  else { start = at(y, m, 1); label = `${y}년 ${m + 1}월`; }
  return { start, end, label };
}

async function loadAnalytics() {
  const body = $('#anaBody');
  if (!$('#anaFrom').value) { const t = kDay(new Date().toISOString()); $('#anaFrom').value = t.slice(0, 8) + '01'; $('#anaTo').value = t; }
  const r = anaRange(state.ar), len = r.end - r.start, prev = { start: new Date(r.start - len), end: r.start };
  const since13 = new Date(Date.now() - 400 * 24 * HOUR);
  const from = new Date(Math.min(since13, prev.start));
  const [leads, cars, used, sellers, costs, settings] = await Promise.all([
    api.leadsAll(from.toISOString()), api.cars(), api.usedList(), api.usedSellers(), api.costs(), api.settings()
  ]);
  let visits = [], visitErr = null;
  try { visits = await api.visits(kDay(from.toISOString())); } catch (e) { visitErr = e.message; }
  state.ana = { r, prev, leads, cars, used, sellers, costs, settings, visits, visitErr };
  renderAnalytics();
}

function renderAnalytics() {
  const A = state.ana, { r, prev } = A, body = $('#anaBody');
  $('#anaPeriod').textContent = `${r.label} · ${kDay(r.start.toISOString())} ~ ${kDay(new Date(r.end - 1).toISOString())} (이전 기간과 비교)`;
  const carById = Object.fromEntries(A.cars.map((c) => [c.id, c]));
  const usedById = Object.fromEntries(A.used.map((u) => [u.id, u]));
  const sellerByEncar = Object.fromEntries(A.sellers.map((s) => [s.encar_id, s]));
  const real = A.leads.filter((l) => l.sms_status !== 'blocked_ip');
  const inR = (iso, R = r) => iso && Date.parse(iso) >= +R.start && Date.parse(iso) < +R.end;
  const L = real.filter((l) => inR(l.created_at)), LP = real.filter((l) => inR(l.created_at, prev));
  const won2 = (n) => won(Math.round(n));
  const isK = (l) => ['contracted', 'delivered'].includes(l.status);
  const contractsIn = (R) => real.filter((l) => isK(l) && inR(l.contracted_at, R));
  const C = contractsIn(r), CP = contractsIn(prev);
  const dayIn = (d, R) => d >= kDay(R.start.toISOString()) && d <= kDay(new Date(R.end - 1).toISOString());
  const V = A.visits.filter((v) => dayIn(v.day, r)), VP = A.visits.filter((v) => dayIn(v.day, prev));
  const sum = (arr, k) => arr.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  const visitors = sum(V, 'visitors'), visitorsP = sum(VP, 'visitors');
  // 차·제조사·월 납입금
  const brandOf = (l) => {
    const c = carById[l.car_id]; if (c) return brandName(c.brand);
    const u = usedById[l.used_car_id]; if (u) return brandName(u.manufacturer) || '중고(기타)';
    const w = String(l.car_name || '').split(/\s+/)[0]; return BRANDS.includes(w) || BRANDS.includes(w.toUpperCase()) ? brandName(w) : '미정';
  };
  const modelOf = (l) => { const c = carById[l.car_id]; if (c) return `${brandName(c.brand)} ${c.name}`; const u = usedById[l.used_car_id]; if (u) return `[중고] ${u.title}`; return l.car_name || '상담 후 결정'; };
  const monthlyOf = (l) => { if (l.detail?.monthly) return Number(l.detail.monthly); const c = carById[l.car_id]; if (c?.monthly_price) return c.monthly_price; const u = usedById[l.used_car_id]; if (u?.monthly_fee) return u.monthly_fee * 10000; return null; };
  const band = (w) => (w == null ? '금액 모름' : w < 300000 ? '30만 원 미만' : w < 400000 ? '30만~40만' : w < 500000 ? '40만~50만' : w < 700000 ? '50만~70만' : w < 1000000 ? '70만~100만' : '100만 이상');
  const BAND_ORDER = ['30만 원 미만', '30만~40만', '40만~50만', '50만~70만', '70만~100만', '100만 이상', '금액 모름'];
  // 묶어서 세기: 신청 / 계약(신청 기준) / 계약률
  const group = (list, keyFn) => {
    const m = new Map();
    list.forEach((l) => { const k = keyFn(l) || '미정'; const g = m.get(k) || { k, n: 0, k2: 0, cancel: 0, wait: 0 }; g.n++; if (isK(l)) g.k2++; if (l.status === 'canceled') g.cancel++; if ((l.status || 'new') === 'new' && Date.now() - Date.parse(l.created_at) > 24 * HOUR) g.wait++; m.set(k, g); });
    return [...m.values()].map((g) => ({ ...g, rate: pct(g.k2, g.n) })).sort((a, b) => b.n - a.n);
  };
  const delta = (a, b) => (b ? `<span class="${a >= b ? 'up' : 'down'}">${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))}%</span>` : '<span class="muted">이전 기록 없음</span>');
  const tile = (k, v, sub) => `<div class="kpi"><small>${k}</small><b>${v}</b><span class="kpi-sub">${sub || ''}</span></div>`;
  // 문자 비용(예상)
  const rc = (A.settings?.sms_recipients || []).length || 1, unit = A.settings?.sms_format === 'long' ? 50 : 20;
  const smsSent = L.filter((l) => l.sms_status === 'sent').length;
  // 광고비 (이번 달·지난 달처럼 한 달 기간일 때)
  const monthKey = kDay(r.start.toISOString()).slice(0, 7);
  const oneMonth = ['month', 'lastmonth'].includes(state.ar);
  const costRow = (A.costs || []).find((c) => c.month === monthKey); const ad = oneMonth && costRow ? costRow.ad_cost : 0;
  const waitAll = real.filter((l) => (l.status || 'new') === 'new' && Date.now() - Date.parse(l.created_at) > 24 * HOUR);

  const tiles = [
    tile('방문자', A.visitErr ? '-' : `${won(visitors)}명`, A.visitErr ? '017 SQL 실행 후 쌓여요' : delta(visitors, visitorsP)),
    tile('상담 신청', `${won(L.length)}건`, `${delta(L.length, LP.length)}${visitors ? ` · 방문 대비 ${pct(L.length, visitors)}%` : ''}`),
    tile('계약 (계약일 기준)', `${won(C.length)}건`, delta(C.length, CP.length)),
    tile('계약률 (신청 → 계약)', `${pct(L.filter(isK).length, L.length)}%`, `이 기간 신청 ${L.length}건 중 ${L.filter(isK).length}건`),
    tile('출고 / 취소', `${L.filter((l) => l.status === 'delivered').length} / ${L.filter((l) => l.status === 'canceled').length}건`, '이 기간 신청 기준'),
    tile('연락 안 한 신규', `<span class="${waitAll.length ? 'bad-num' : ''}">${waitAll.length}건</span>`, '24시간 넘게 "신규" 그대로 (전체 기간)'),
    tile('문자 (예상 비용)', `${won(smsSent * rc)}통`, `약 ${won(smsSent * rc * unit)}원 · 받는 번호 ${rc}명 기준`),
    oneMonth ? tile('광고비 → 신청·계약당', ad ? `${won(ad)}원` : '입력 전', ad ? `신청당 ${L.length ? won2(ad / L.length) : '-'}원 · 계약당 ${C.length ? won2(ad / C.length) : '-'}원` : '아래 월별 표에서 입력') : ''
  ].join('');

  // 일별 신청·계약 막대
  const days = []; { const last = kDay(new Date(r.end - 1).toISOString()); for (let d = new Date(kDay(r.start.toISOString()) + 'T00:00:00Z'); ; d.setUTCDate(d.getUTCDate() + 1)) { const k = d.toISOString().slice(0, 10); days.push(k); if (k >= last || days.length > 400) break; } }
  const byDay = (list, k) => { const m = {}; list.forEach((l) => { const d = kDay(l[k]); m[d] = (m[d] || 0) + 1; }); return m; };
  const dL = byDay(L, 'created_at'), dC = byDay(C, 'contracted_at');
  const dV = {}; V.forEach((v) => { dV[v.day] = (dV[v.day] || 0) + v.visitors; });
  const dayChart = days.length <= 120 ? barsByDay(days, dL, dC, dV) : monthBars(L, C);

  // 요일 × 시간
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0)); L.forEach((l) => { const d = kDate(l.created_at); heat[d.getUTCDay()][d.getUTCHours()]++; });
  const heatMax = Math.max(1, ...heat.flat());

  const gBrand = group(L, brandOf), gModel = group(L, modelOf).slice(0, 10), gBand = group(L, (l) => band(monthlyOf(l))).sort((a, b) => BAND_ORDER.indexOf(a.k) - BAND_ORDER.indexOf(b.k));
  const gKind = group(L, (l) => (KIND[l.kind || 'quote'] || KIND.quote)[0]), gType = group(L, (l) => l.customer_type || '개인');
  const gStaff = group(L, (l) => l.assignee || '(담당자 없음)');
  const gSrc = group(L, (l) => SRC_NAME[l.source] || (l.source ? l.source : '기록 전'));
  const vSrc = {}; V.forEach((v) => { const k = SRC_NAME[v.source] || v.source; vSrc[k] = (vSrc[k] || 0) + v.visitors; });
  Object.keys(vSrc).forEach((k) => { if (!gSrc.find((g) => g.k === k)) gSrc.push({ k, n: 0, k2: 0, rate: 0, cancel: 0, wait: 0 }); });
  const kwV = {}; V.filter((v) => v.keyword).forEach((v) => { kwV[v.keyword] = (kwV[v.keyword] || 0) + v.visitors; });
  const gKw = group(L.filter((l) => l.keyword), (l) => l.keyword); Object.keys(kwV).forEach((k) => { if (!gKw.find((g) => g.k === k)) gKw.push({ k, n: 0, k2: 0, rate: 0 }); });
  gKw.forEach((g) => { g.v = kwV[g.k] || 0; }); gKw.sort((a, b) => b.n - a.n || b.v - a.v);
  const pages = {}; V.forEach((v) => { pages[v.path] = (pages[v.path] || 0) + v.views; });
  const PAGE_NAME = { '/': '메인', '/index.html': '메인', '/cars.html': '신차 장기렌트', '/instant.html': '즉시출고', '/used.html': '중고렌트 목록', '/used-car.html': '중고렌트 상세', '/self-quote.html': '셀프 견적', '/verify.html': '견적 검증', '/apply.html': '견적 요청', '/privacy.html': '개인정보처리방침' };
  const gPage = Object.entries(pages).map(([k, n]) => ({ k: PAGE_NAME[k] || k, n })).sort((a, b) => b.n - a.n);
  const self = L.filter((l) => l.kind === 'self' && l.detail);
  const gSeller = group(L.filter((l) => l.used_car_id), (l) => { const u = usedById[l.used_car_id]; const s = u && sellerByEncar[u.encar_id]; return s ? (s.seller_name || s.seller_id) : '판매자 미확인'; });

  // 월별 요약 (최근 12개월)
  const months = []; { const n = new Date(Date.now() + KST); for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - i, 1)); months.push(d.toISOString().slice(0, 7)); } }
  const mRows = months.map((mk) => {
    const lm = real.filter((l) => kDay(l.created_at).startsWith(mk)), cm = real.filter((l) => isK(l) && l.contracted_at && kDay(l.contracted_at).startsWith(mk));
    const vm = A.visits.filter((v) => v.day.startsWith(mk)).reduce((a, v) => a + v.visitors, 0);
    const cost = (A.costs || []).find((c) => c.month === mk)?.ad_cost || 0;
    return { mk, n: lm.length, c: cm.length, v: vm, cost, rate: pct(lm.filter(isK).length, lm.length) };
  }).reverse();
  // 기록이 시작된 달까지만 (빈 달이 길게 늘어지지 않게)
  while (mRows.length > 1 && !mRows.at(-1).n && !mRows.at(-1).v && !mRows.at(-1).cost) mRows.pop();

  const tips = suggestions({ L, LP, C, heat, gModel: group(L, modelOf), gSrc, gKw, gStaff, self, waitAll, visitors, settings: A.settings });

  body.innerHTML = `
    <div class="kpis ana-kpis">${tiles}</div>
    <div class="panel pad ana-tips"><h2>다음 달 영업 제안</h2>${tips.length ? `<ul>${tips.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="muted">신청이 더 쌓이면(20건 이상) 차종·시간대·유입 경로를 보고 제안을 만들어 드려요.</p>'}</div>
    <div class="ana-grid">
      <div class="panel pad span2"><h2>날짜별 신청 · 계약 <small class="muted">막대 위에 올리면 숫자</small></h2>${dayChart}</div>
      <div class="panel pad span2"><h2>요일 · 시간대별 신청 <small class="muted">진할수록 많음 → 이 시간에 바로 응대할 사람 배치</small></h2>${heatmap(heat, heatMax)}</div>
      ${rankPanel('제조사별', gBrand, ['신청', '계약', '계약률'])}
      ${rankPanel('차종 TOP 10', gModel, ['신청', '계약', '계약률'])}
      ${rankPanel('월 납입금 구간별', gBand, ['신청', '계약', '계약률'], true)}
      ${rankPanel('신청 종류별', gKind, ['신청', '계약', '계약률'])}
      ${rankPanel('고객 구분별', gType, ['신청', '계약', '계약률'])}
      ${staffPanel(gStaff)}
      ${srcPanel(gSrc, vSrc, A.visitErr)}
      ${kwPanel(gKw.slice(0, 15), A.visitErr)}
      ${simplePanel('페이지별 조회수', gPage, '조회', A.visitErr ? '017 SQL 실행 후 쌓여요' : '아직 기록이 없어요')}
      ${selfPanel(self)}
      ${rankPanel('중고렌트 판매자별 문의', gSeller, ['문의', '계약', '계약률'])}
      <div class="panel pad span2"><h2>월별 요약 <small class="muted">광고비를 넣으면 신청·계약 1건당 비용이 나와요</small></h2>${monthTable(mRows, A.costs)}</div>
    </div>`;
  if (A.costs === null) $$('[data-cost]', body).forEach((i) => { i.disabled = true; i.placeholder = '017 SQL 필요'; });
}

function barsByDay(days, dL, dC, dV) {
  const max = Math.max(1, ...days.map((d) => dL[d] || 0));
  const W = Math.max(8, Math.min(26, Math.floor(860 / days.length)));
  return `<div class="dbars" style="--bw:${W}px">${days.map((d) => {
    const n = dL[d] || 0, c = dC[d] || 0, dt = new Date(d + 'T00:00:00Z'), dow = dt.getUTCDay();
    return `<div class="dcol${dow === 0 || dow === 6 ? ' we' : ''}" data-tip="${d.slice(5).replace('-', '/')} (${DOW[dow]}) · 신청 ${n}건 · 계약 ${c}건${dV[d] != null ? ` · 방문 ${dV[d]}명` : ''}">
      <div class="dstack"><span class="db" style="height:${(n / max) * 100}%"></span>${c ? `<span class="dk" style="bottom:calc(${(Math.min(c, max) / max) * 100}% - 5px)"></span>` : ''}</div>
      <i>${dt.getUTCDate() === 1 || days.length <= 31 ? dt.getUTCDate() : ''}</i></div>`;
  }).join('')}</div><div class="legend"><span><i class="sw-b"></i>신청</span><span><i class="sw-k"></i>계약 (그날 계약된 건수)</span><span class="muted">주말은 연한 배경</span></div>`;
}
function monthBars(L, C) {
  const m = {}; L.forEach((l) => { const k = kDay(l.created_at).slice(0, 7); m[k] = m[k] || { n: 0, c: 0 }; m[k].n++; }); C.forEach((l) => { const k = kDay(l.contracted_at).slice(0, 7); m[k] = m[k] || { n: 0, c: 0 }; m[k].c++; });
  const keys = Object.keys(m).sort(); const days = keys.map((k) => k + '-01');
  return barsByDay(days, Object.fromEntries(keys.map((k) => [k + '-01', m[k].n])), Object.fromEntries(keys.map((k) => [k + '-01', m[k].c])), {});
}
function heatmap(h, max) {
  const cell = (n, d, hr) => `<td data-tip="${DOW[d]}요일 ${hr}시~${hr + 1}시 · ${n}건" style="background:${n ? `color-mix(in srgb, #257de0 ${Math.round(12 + (n / max) * 88)}%, #fff)` : '#F4F6F9'};color:${n / max > 0.55 ? '#fff' : '#3A4656'}">${n || ''}</td>`;
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `<div class="tbl-wrap"><table class="heat"><thead><tr><th></th>${Array.from({ length: 24 }, (_, i) => `<th>${i}</th>`).join('')}<th>합계</th></tr></thead><tbody>${order.map((d) => `<tr><th>${DOW[d]}</th>${h[d].map((n, hr) => cell(n, d, hr)).join('')}<td class="tot">${h[d].reduce((a, b) => a + b, 0)}</td></tr>`).join('')}</tbody></table></div>`;
}
function bar(v, max) { return `<span class="rbar"><span style="width:${max ? Math.max(2, (v / max) * 100) : 0}%"></span></span>`; }
function rankPanel(title, rows, cols, keepOrder) {
  if (!rows.length) return `<div class="panel pad"><h2>${title}</h2><p class="muted">이 기간에 신청이 없어요.</p></div>`;
  const max = Math.max(...rows.map((r) => r.n));
  return `<div class="panel pad"><h2>${title}</h2><table class="rank"><thead><tr><th></th><th></th><th>${cols[0]}</th><th>${cols[1]}</th><th>${cols[2]}</th></tr></thead><tbody>${rows.map((r) => `<tr data-tip="${esc(r.k)} · ${cols[0]} ${r.n}건 · 계약 ${r.k2}건 (${r.rate}%)"><td class="rk">${esc(r.k)}</td><td>${bar(r.n, max)}</td><td class="n">${r.n}</td><td class="n">${r.k2}</td><td class="n ${r.n >= 3 && r.rate >= 20 ? 'good-num' : ''}">${r.rate}%</td></tr>`).join('')}</tbody></table></div>`;
}
function simplePanel(title, rows, unit, empty) {
  if (!rows.length) return `<div class="panel pad"><h2>${title}</h2><p class="muted">${empty}</p></div>`;
  const max = Math.max(...rows.map((r) => r.n));
  return `<div class="panel pad"><h2>${title}</h2><table class="rank"><tbody>${rows.slice(0, 10).map((r) => `<tr data-tip="${esc(r.k)} · ${unit} ${won(r.n)}"><td class="rk">${esc(r.k)}</td><td>${bar(r.n, max)}</td><td class="n">${won(r.n)}</td></tr>`).join('')}</tbody></table></div>`;
}
function staffPanel(rows) {
  if (!rows.length) return '<div class="panel pad"><h2>담당자별</h2><p class="muted">이 기간에 신청이 없어요.</p></div>';
  const max = Math.max(...rows.map((r) => r.n));
  return `<div class="panel pad"><h2>담당자별 <small class="muted">상담 목록에서 담당자를 지정하면 쌓여요</small></h2><table class="rank"><thead><tr><th></th><th></th><th>배정</th><th>계약</th><th>계약률</th><th>취소</th><th>미연락</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="rk">${esc(r.k)}</td><td>${bar(r.n, max)}</td><td class="n">${r.n}</td><td class="n">${r.k2}</td><td class="n">${r.rate}%</td><td class="n">${r.cancel}</td><td class="n ${r.wait ? 'bad-num' : ''}">${r.wait}</td></tr>`).join('')}</tbody></table></div>`;
}
function srcPanel(rows, vSrc, err) {
  const list = rows.map((r) => ({ ...r, v: vSrc[r.k] || 0 })).sort((a, b) => b.n - a.n || b.v - a.v);
  if (!list.length) return `<div class="panel pad"><h2>유입 경로별</h2><p class="muted">${err ? '017 SQL 실행 후 쌓여요' : '아직 기록이 없어요'}</p></div>`;
  const max = Math.max(...list.map((r) => r.n), 1);
  return `<div class="panel pad"><h2>유입 경로별 <small class="muted">어디서 와서 신청했나</small></h2><table class="rank"><thead><tr><th></th><th></th><th>방문</th><th>신청</th><th>전환율</th><th>계약</th></tr></thead><tbody>${list.map((r) => `<tr><td class="rk">${esc(r.k)}</td><td>${bar(r.n, max)}</td><td class="n">${won(r.v)}</td><td class="n">${r.n}</td><td class="n">${r.v ? pct(r.n, r.v) + '%' : '-'}</td><td class="n">${r.k2}</td></tr>`).join('')}</tbody></table></div>`;
}
function kwPanel(rows, err) {
  if (!rows.length) return `<div class="panel pad"><h2>광고 키워드 · 검색어 TOP 15</h2><p class="muted">${err ? '017 SQL 실행 후 쌓여요' : '네이버 광고에서 "자동 추적 URL"을 켜면 키워드가 기록돼요'}</p></div>`;
  const max = Math.max(...rows.map((r) => r.n), 1);
  return `<div class="panel pad"><h2>광고 키워드 · 검색어 TOP 15</h2><table class="rank"><thead><tr><th></th><th></th><th>방문</th><th>신청</th><th>계약</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="rk">${esc(r.k)}</td><td>${bar(r.n, max)}</td><td class="n">${won(r.v)}</td><td class="n">${r.n}</td><td class="n">${r.k2}</td></tr>`).join('')}</tbody></table></div>`;
}
function selfPanel(self) {
  if (!self.length) return '<div class="panel pad"><h2>셀프 견적에서 고른 조건</h2><p class="muted">이 기간에 셀프 견적 신청이 없어요.</p></div>';
  const top = (k) => { const m = {}; self.forEach((l) => { const v = l.detail?.[k]; if (v) m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 4); };
  const block = (t, k) => { const rows = top(k); const max = Math.max(1, ...rows.map((r) => r[1])); return `<p class="sub">${t}</p><table class="rank"><tbody>${rows.map(([v, n]) => `<tr><td class="rk">${esc(v)}</td><td>${bar(n, max)}</td><td class="n">${n}</td></tr>`).join('')}</tbody></table>`; };
  return `<div class="panel pad"><h2>셀프 견적에서 고른 조건 <small class="muted">${self.length}건</small></h2>${block('계약 기간', 'term')}${block('선수금·보증금', 'deposit')}${block('연 주행거리', 'mileage')}</div>`;
}
function monthTable(rows, costs) {
  return `<div class="tbl-wrap"><table class="mtab"><thead><tr><th>월</th><th>방문자</th><th>신청</th><th>전환율</th><th>계약</th><th>계약률</th><th>광고비 (원)</th><th>신청당</th><th>계약당</th></tr></thead><tbody>${rows.map((m) => `<tr><td><b>${m.mk.replace('-', '.')}</b></td><td class="n">${won(m.v)}</td><td class="n">${m.n}</td><td class="n">${m.v ? pct(m.n, m.v) + '%' : '-'}</td><td class="n">${m.c}</td><td class="n">${m.rate}%</td>
    <td><input class="cost" data-cost="${m.mk}" inputmode="numeric" value="${m.cost ? won(m.cost) : ''}" placeholder="0" aria-label="${m.mk} 광고비"></td><td class="n">${m.cost && m.n ? won(Math.round(m.cost / m.n)) : '-'}</td><td class="n">${m.cost && m.c ? won(Math.round(m.cost / m.c)) : '-'}</td></tr>`).join('')}</tbody></table></div>`;
}

function suggestions({ L, LP, C, heat, gModel, gSrc, gKw, gStaff, self, waitAll, visitors, settings }) {
  const t = [];
  if (waitAll.length) t.push(`<b class="bad-num">아직 연락 안 한 신규 상담 ${waitAll.length}건</b>이 하루 넘게 남아 있어요. 오래될수록 계약률이 떨어지니 먼저 연락하고 상태를 "상담중"으로 바꿔 주세요.`);
  if (settings?.sms_balance != null && settings.sms_balance < (settings.sms_low_balance ?? 3000)) t.push(`문자 잔액이 ${won(settings.sms_balance)}원이에요. 광고 기간에 문자가 끊기지 않게 충전·자동 충전을 확인하세요.`);
  if (L.length < 20) return t;
  if (LP.length >= 10) { const d = Math.round(((L.length - LP.length) / LP.length) * 100); t.push(`신청이 이전 기간보다 <b>${d >= 0 ? d + '% 늘었어요' : -d + '% 줄었어요'}</b> (${LP.length} → ${L.length}건).${d < -15 ? ' 광고 예산·키워드·메인 배너 차량을 점검해 보세요.' : ''}`); }
  // 시간대
  let best = [0, 0, 0]; const dayTot = heat.map((r) => r.reduce((a, b) => a + b, 0));
  heat.forEach((r, d) => r.forEach((n, h) => { const two = n + (r[h + 1] || 0); if (two > best[0]) best = [two, d, h]; }));
  if (best[0] >= 3) t.push(`신청이 가장 몰리는 때는 <b>${DOW[best[1]]}요일 ${best[2]}~${best[2] + 2}시</b>예요. 이 시간엔 바로 전화할 수 있게 담당자를 비워 두세요.`);
  const bd = dayTot.indexOf(Math.max(...dayTot)); if (dayTot[bd]) t.push(`요일로는 <b>${DOW[bd]}요일</b> 신청이 가장 많아요 (${dayTot[bd]}건). 광고 예산을 이 요일에 더 쓰는 것도 방법이에요.`);
  // 차종
  const good = gModel.filter((g) => g.n >= 3).sort((a, b) => b.rate - a.rate)[0];
  if (good && good.rate > 0) t.push(`계약률이 가장 높은 차는 <b>${esc(good.k)}</b> (${good.n}건 중 ${good.k2}건, ${good.rate}%). 메인 배너 1순위나 광고 문구에 올려 보세요.`);
  const weak = gModel.filter((g) => g.n >= 4 && g.k2 === 0).slice(0, 2);
  if (weak.length) t.push(`<b>${weak.map((g) => esc(g.k)).join(', ')}</b>은 신청은 많은데 계약이 아직 없어요. 다른 곳 조건과 비교해 월 납입금·조건을 다시 확인해 보세요.`);
  // 유입
  const src = gSrc.filter((g) => g.n >= 3).sort((a, b) => b.rate - a.rate);
  if (src.length >= 2) t.push(`유입 경로 중 계약률은 <b>${esc(src[0].k)}</b>가 가장 높고(${src[0].rate}%), <b>${esc(src.at(-1).k)}</b>가 가장 낮아요(${src.at(-1).rate}%).`);
  const deadKw = gKw.filter((g) => g.v >= 30 && g.n === 0).slice(0, 3);
  if (deadKw.length) t.push(`방문은 있는데 신청이 0건인 키워드: <b>${deadKw.map((g) => esc(g.k)).join(', ')}</b>. 광고비만 나가는 키워드라 중단이나 입찰가 낮추기를 검토하세요.`);
  if (visitors >= 100) { const cv = pct(L.length, visitors); t.push(`방문 대비 신청 비율은 <b>${cv}%</b>예요.${cv < 1 ? ' 1%보다 낮으면 첫 화면 가격·혜택 문구를 더 눈에 띄게 바꿔 보세요.' : ''}`); }
  // 셀프 견적 조건
  if (self.length >= 5) { const m = {}; self.forEach((l) => { const k = [l.detail?.term, l.detail?.deposit].filter(Boolean).join(' · '); if (k) m[k] = (m[k] || 0) + 1; }); const top = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; if (top) t.push(`셀프 견적에서 가장 많이 고른 조건은 <b>${esc(top[0])}</b> (${top[1]}건). 이 조건 기준 특판가를 미리 준비해 두면 상담이 빨라져요.`); }
  // 담당자
  const st = gStaff.filter((g) => g.k !== '(담당자 없음)' && g.n >= 5).sort((a, b) => b.rate - a.rate);
  if (st.length >= 2 && st[0].rate - st.at(-1).rate >= 10) t.push(`담당자별 계약률 차이가 커요: ${st.map((g) => `${esc(g.k)} ${g.rate}%`).join(', ')}. 잘 되는 상담 방식을 공유해 보세요.`);
  const none = gStaff.find((g) => g.k === '(담당자 없음)'); if (none && none.n >= 5) t.push(`담당자가 비어 있는 상담이 ${none.n}건이에요. 담당자를 지정해야 사원별 분석이 정확해져요.`);
  return t;
}

/* ---------- 분석 보고서: 지금 화면(선택한 기간)을 파일 하나로 ---------- */
async function buildReport() {
  if (!state.ana) throw new Error('분석 화면을 먼저 불러와 주세요');
  const css = await fetch('/admin/admin.css').then((r) => r.text()).catch(() => '');
  const body = $('#anaBody').cloneNode(true);
  // 광고비 입력칸은 글자로 바꿈
  body.querySelectorAll('input').forEach((i) => { const sp = document.createElement('span'); sp.textContent = i.value || '-'; i.replaceWith(sp); });
  const r = state.ana.r, brand = cfg.brand || '중앙센터';
  const made = new Date(Date.now() + KST).toISOString().slice(0, 16).replace('T', ' ');
  const period = $('#anaPeriod').textContent;
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(brand)} 홈페이지 분석 보고서 · ${esc(r.label)}</title>
<style>${css}
body{background:#F4F6F9;margin:0;font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#1F2733}
.rep{max-width:1180px;margin:0 auto;padding:32px 24px 60px}
.rep-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:3px solid #E8501E;padding-bottom:14px;margin-bottom:22px}
.rep-head h1{margin:0;font-size:26px}.rep-head p{margin:6px 0 0;color:#5B677A;font-size:14px}
.rep-foot{margin-top:28px;color:#8A94A3;font-size:12px;text-align:center}
.no-print{position:fixed;right:18px;bottom:18px}
@media print{body{background:#fff}.rep{padding:0}.no-print{display:none}.panel{break-inside:avoid}@page{size:A4;margin:12mm}}
</style></head><body><div class="rep">
<div class="rep-head"><div><h1>${esc(brand)} 홈페이지 분석 보고서</h1><p>${esc(period)}</p></div><p>만든 날 ${made}</p></div>
${body.innerHTML}
<p class="rep-foot">관리자 화면 › 분석에서 만든 보고서예요. 차단된 장난 신청은 숫자에서 뺐어요.</p>
</div><button class="btn btn-accent no-print" onclick="print()">🖨 인쇄 · PDF로 저장</button></body></html>`;
  return { html, name: `${brand}_분석보고서_${kDay(r.start.toISOString())}_${kDay(new Date(r.end - 1).toISOString())}.html` };
}
$('#anaReport').addEventListener('click', async () => {
  try {
    const { html, name } = await buildReport();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('보고서 파일을 내려받았어요. 더블클릭하면 열려요');
  } catch (err) { toast('보고서 만들기 실패: ' + err.message); }
});
$('#anaPdf').addEventListener('click', async () => {
  const w = window.open('', '_blank'); // 팝업 차단을 피하려고 먼저 창을 엶
  try {
    const { html } = await buildReport();
    if (!w) return toast('팝업이 막혔어요. 주소창 오른쪽에서 팝업을 허용해 주세요');
    w.document.open(); w.document.write(html); w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch { /* 사용자가 창을 닫음 */ } }, 600);
  } catch (err) { if (w) w.close(); toast('PDF 만들기 실패: ' + err.message); }
});
// 직접 기간 고르기: 시작일·종료일 넣고 [기간 적용]
$('#anaApply').addEventListener('click', () => {
  const f = $('#anaFrom').value, t = $('#anaTo').value;
  if (!f || !t) return toast('시작일과 종료일을 둘 다 골라 주세요');
  if (f > t) return toast('시작일이 종료일보다 늦어요');
  if ((Date.parse(t) - Date.parse(f)) / 86400000 > 366) return toast('기간은 1년(366일)까지 볼 수 있어요');
  state.ar = 'custom'; state.arFrom = f; state.arTo = t;
  $$('#anaRange [data-ar]').forEach((x) => x.setAttribute('aria-pressed', 'false'));
  $('#anaCustom').classList.add('on');
  loadAnalytics().catch((err) => toast('불러오기 실패: ' + err.message));
});
$('#anaRange').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ar]'); if (!b) return;
  $('#anaCustom').classList.remove('on');
  state.ar = b.dataset.ar; $$('#anaRange [data-ar]').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
  loadAnalytics().catch((err) => toast('불러오기 실패: ' + err.message));
});
$('#anaBody').addEventListener('change', async (e) => {
  const i = e.target.closest('[data-cost]'); if (!i) return;
  const v = Math.max(0, Math.round(Number(i.value.replace(/[^0-9]/g, '')) || 0));
  try { await api.saveCost(i.dataset.cost, v); toast(`${i.dataset.cost} 광고비 ${won(v)}원 저장`); const c = (state.ana.costs ||= []).find((x) => x.month === i.dataset.cost); if (c) c.ad_cost = v; else state.ana.costs.push({ month: i.dataset.cost, ad_cost: v }); renderAnalytics(); }
  catch (err) { toast('저장 실패: ' + err.message + (/monthly_costs|schema cache/i.test(err.message) ? ' — Supabase에서 017 SQL을 먼저 실행해 주세요' : '')); }
});
// 마우스를 올리면 숫자 보여주기 (분석 화면)
(() => {
  const tip = document.createElement('div'); tip.className = 'ana-tip'; tip.hidden = true; document.body.appendChild(tip);
  document.addEventListener('mouseover', (e) => { const t = e.target.closest('#anaBody [data-tip]'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; });
  document.addEventListener('mousemove', (e) => { if (tip.hidden) return; tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 16) + 'px'; });
})();



/* ---------- 엔카 연동 점검 (홈서버가 30분마다 보냄, 중고렌트 화면 위) ---------- */
function renderSyncRep(rows) {
  const box = $('#syncRep');
  if (!rows || !rows.length) { box.classList.add('hidden'); return; }
  const sum = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const miss = rows.some((r) => r.missing == null) ? null : sum('missing');
  const last = rows.map((r) => r.checked_at).filter(Boolean).sort().at(-1);
  const stale = last && Date.now() - Date.parse(last) > 2 * HOUR;
  const bad = sum('pending') + sum('error') + (miss || 0);
  const fresh = !last; // 홈서버를 켠 뒤 아직 엔카를 한 바퀴 확인하기 전
  const encarLink = (id) => `<a href="https://fem.encar.com/cars/detail/${esc(id)}" target="_blank" rel="noopener">${esc(id)}</a>`;
  const chip = (k, v, cls = '') => `<span class="sr-chip ${cls}">${k} <b>${won(v)}</b></span>`;
  box.innerHTML = `<div class="sr-head">
      <div><b>엔카 연동 점검</b> <span class="pill ${fresh ? 'p-gray' : stale ? 'p-bad' : bad ? 'p-skip' : 'p-ok'}">${fresh ? '확인 전' : stale ? '확인 멈춤' : bad ? '확인 필요' : '정상'}</span>
        <small class="muted">홈서버가 30분마다 엔카와 맞춰 봐요 · 마지막 확인 ${last ? fmtTime(last) : '아직 없음 — 홈서버가 다음 확인(30분 안)을 마치면 숫자가 채워져요'}${stale ? ' · <b class="bad-num">2시간 넘게 확인이 없어요. 홈서버를 확인해 주세요</b>' : ''}</small></div>
      <button class="btn btn-sm" type="button" id="srToggle" aria-expanded="false">판매자별 보기</button></div>
    <div class="sr-sum">${chip('엔카 판매중', sum('encar'))}<span class="sr-arrow">→</span>${chip('홈페이지 올림', sum('sale'), 'ok')}
      ${chip('일반 판매(월 납입금 없음)', sum('skip_rent'))}${chip('신차 매물', sum('skip_new'))}${chip('차량번호 중복', sum('dup'))}
      ${sum('pending') ? chip('올릴 차례', sum('pending'), 'warn') : ''}${sum('error') ? chip('올리기 실패', sum('error'), 'bad') : ''}
      ${miss == null ? '' : chip('홈페이지에 안 보임', miss, miss ? 'bad' : '')}</div>
    <div class="sr-detail hidden" id="srDetail"><div class="tbl-wrap"><table class="sr-tbl"><thead><tr><th>판매자</th><th>엔카 판매중</th><th>홈페이지 올림</th><th>일반 판매</th><th>신차</th><th>중복</th><th>대기</th><th>실패</th><th>안 보임</th><th>판매완료 누적</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><b>${esc(r.seller_name || r.seller_id)}</b><br><small class="muted">${esc(r.seller_id)}</small></td><td class="n">${r.encar}</td><td class="n"><b>${r.sale}</b></td><td class="n">${r.skip_rent}</td><td class="n">${r.skip_new}</td><td class="n">${r.dup}</td>
        <td class="n">${r.pending ? `<span class="warn-num" title="${esc((r.pending_ids || []).join(', '))}">${r.pending}</span>` : 0}</td>
        <td class="n">${r.error ? `<span class="bad-num">${r.error}</span><br><small>${(r.error_ids || []).slice(0, 3).map(encarLink).join(' ')}</small>` : 0}</td>
        <td class="n">${r.missing == null ? '-' : r.missing ? `<span class="bad-num">${r.missing}</span><br><small>${(r.missing_ids || []).slice(0, 3).map(encarLink).join(' ')}</small>` : 0}</td><td class="n">${r.sold_total}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted sr-help">엔카 판매중 = 홈페이지 올림 + 일반 판매 + 신차 + 중복 + 대기 + 실패. <b>대기</b>는 30분마다 몇 대씩 올라가는 중인 차, <b>안 보임</b>은 올렸는데 홈페이지에 판매중으로 안 보이는 차예요(여기서 숨김·판매완료·삭제했다면 정상). 번호를 누르면 엔카 매물이 열려요.</p></div>`;
  box.classList.remove('hidden');
  $('#srToggle').onclick = (e) => { const d = $('#srDetail'); d.classList.toggle('hidden'); e.target.setAttribute('aria-expanded', String(!d.classList.contains('hidden'))); e.target.textContent = d.classList.contains('hidden') ? '판매자별 보기' : '접기'; };
}

/* ---------- SK 즉시출고 연동 점검 (홈페이지 서버가 6시간마다 저장, 신차 관리 화면 위) ---------- */
function renderSkRep(r, all) {
  const box = $('#skRep');
  if (!r) { box.classList.add('hidden'); return; }
  const manual = (all || []).filter((c) => c.source !== 'skdirect' && !c.deleted_at);
  const stale = r.checked_at && Date.now() - Date.parse(r.checked_at) > 8 * HOUR;
  const bad = (r.missing || 0) + (r.held || 0);
  const chip = (k, v, cls = '') => `<span class="sr-chip ${cls}">${k} <b>${won(v || 0)}</b></span>`;
  box.innerHTML = `<div class="sr-head">
      <div><b>SK 즉시출고 연동 점검</b> <span class="pill ${stale ? 'p-bad' : bad ? 'p-skip' : 'p-ok'}">${stale ? '확인 멈춤' : bad ? '확인 필요' : '정상'}</span>
        <small class="muted">6시간마다 SK렌터카 다이렉트 빠른배송 목록과 맞춰 봐요 · 마지막 확인 ${r.checked_at ? fmtTime(r.checked_at) : '-'}${stale ? ' · <b class="bad-num">8시간 넘게 확인이 없어요. 홈서버를 확인해 주세요</b>' : ''}</small></div></div>
    <div class="sr-sum">${chip('SK 빠른배송', r.sk_total)}<span class="sr-arrow">→</span>${chip('홈페이지에 보임', r.shown, 'ok')}
      ${r.added ? chip('이번에 새로', r.added) : ''}${r.hidden ? chip('SK에서 빠져 숨김', r.hidden) : ''}${r.held ? chip('보류(한꺼번에 많이 빠짐)', r.held, 'warn') : ''}
      ${r.no_photo ? chip('사진 없음', r.no_photo, 'warn') : ''}${r.admin_deleted ? chip('여기서 삭제한 SK 차', r.admin_deleted) : ''}
      ${r.missing ? chip('홈페이지에 안 보임', r.missing, 'bad') : ''}
      <span class="sr-sep"></span>${chip('직접 등록한 차', manual.length)}</div>
    ${r.missing ? `<p class="muted sr-help">안 보이는 차: ${(r.missing_ids || []).map(esc).join(', ')} — 노출이 꺼졌는지 확인해 주세요.</p>` : ''}
    ${r.held ? `<p class="muted sr-help">SK 목록에서 한꺼번에 절반 넘게 빠지면 SK 쪽 오류일 수 있어서 숨기지 않고 보류해요. 다음 확인 때 다시 맞춰요.</p>` : ''}`;
  box.classList.remove('hidden');
}
