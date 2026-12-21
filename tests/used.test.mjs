import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleUsedSync, tokenOk } from '../netlify/lib/used.mjs';
import { handleLead } from '../netlify/lib/lead.mjs';

const TOKEN = 'x'.repeat(32);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
function mem() {
  const rows = new Map(); const files = []; const sellers = new Map();
  return {
    rows, files, sellers,
    db: {
      setSellers: async (items) => items.forEach((x) => sellers.set(x.encar_id, x)),
      upsertUsed: async (r) => { const cur = rows.get(r.encar_id) || { id: 'u' + rows.size, photos: [], visible: true }; const n = { ...cur, ...r }; rows.set(r.encar_id, n); return n; },
      getUsed: async (id) => rows.get(id) || null,
      patchUsed: async (id, p) => Object.assign(rows.get(id), p),
      listUsed: async () => [...rows.values()].map((r) => ({ encar_id: r.encar_id, status: r.status }))
    },
    storage: {
      upload: async (b, path) => { files.push(b + '/' + path); return `https://x.supabase.co/storage/v1/object/public/${b}/${path}`; },
      remove: async (b, paths) => { paths.forEach((p) => files.push('DEL ' + b + '/' + p)); }
    }
  };
}
const deps = (m) => ({ token: TOKEN, now: () => Date.parse('2026-12-15T10:00:00Z'), db: m.db, storage: m.storage });

test('토큰이 틀리거나 짧으면 거절', async () => {
  assert.equal((await handleUsedSync({ action: 'list' }, 'nope', deps(mem()))).status, 401);
  assert.equal(tokenOk('short', 'short'), false);
  assert.equal(tokenOk(TOKEN, ' SITE_SYNC_TOKEN=' + TOKEN + '\n'), true);
  assert.equal(tokenOk(TOKEN, '"' + TOKEN + '"'), true);
});

test('판매자 계정: 등록 때 같이 저장, 따로 일괄 저장, 손님용 표(used_cars)에는 안 들어감', async () => {
  const m = mem(); const d = deps(m);
  await handleUsedSync({ action: 'upsert', car: { encar_id: '41234567', title: '쏘렌토', seller_id: 'ehfql2005', seller_name: '호정' } }, TOKEN, d);
  assert.equal(m.sellers.get('41234567').seller_name, '호정');
  assert.equal('seller_id' in m.rows.get('41234567'), false);
  const r = await handleUsedSync({ action: 'sellers', items: [{ encar_id: '41234568', seller_id: 'zxc9023', seller_name: '종화' }, { encar_id: 'bad', seller_id: 'x' }, { encar_id: '41234569' }] }, TOKEN, d);
  assert.equal(r.body.n, 1); assert.equal(m.sellers.get('41234568').seller_id, 'zxc9023');
});

test('등록 → 사진 → 판매완료 → 다시 판매중', async () => {
  const m = mem(); const d = deps(m);
  let r = await handleUsedSync({ action: 'upsert', car: { encar_id: '41234567', title: '기아 쏘렌토', monthly_fee: '65', mileage: 12000, contents: '줄1\n줄2 https://spam.com' } }, TOKEN, d);
  assert.equal(r.status, 200);
  const row = m.rows.get('41234567');
  assert.equal(row.status, 'sale'); assert.equal(row.monthly_fee, 65); assert.equal(row.contents, '줄1\n줄2 ');
  assert.equal(row.encar_url, 'https://fem.encar.com/cars/detail/41234567');
  await handleUsedSync({ action: 'photo', encar_id: '41234567', seq: 2, data: JPG }, TOKEN, d);
  await handleUsedSync({ action: 'photo', encar_id: '41234567', seq: 1, data: JPG }, TOKEN, d);
  assert.deepEqual(row.photos, ['https://x.supabase.co/storage/v1/object/public/used-photos/41234567/001.jpg', 'https://x.supabase.co/storage/v1/object/public/used-photos/41234567/002.jpg']);
  assert.equal((await handleUsedSync({ action: 'photo', encar_id: '41234567', seq: 3, data: Buffer.from('nope').toString('base64') }, TOKEN, d)).status, 400);
  await handleUsedSync({ action: 'status', encar_id: '41234567', status: 'sold' }, TOKEN, d);
  assert.equal(row.status, 'sold'); assert.ok(row.sold_at);
  await handleUsedSync({ action: 'upsert', car: { encar_id: '41234567', title: '기아 쏘렌토' } }, TOKEN, d);
  const again = m.rows.get('41234567');
  assert.equal(again.status, 'sale'); assert.equal(again.sold_at, null); assert.equal(again.photos.length, 2);
});

test('사진은 등록 전 차량이면 404, 잘못된 id는 400', async () => {
  const d = deps(mem());
  assert.equal((await handleUsedSync({ action: 'photo', encar_id: '41234567', seq: 1, data: JPG }, TOKEN, d)).status, 404);
  assert.equal((await handleUsedSync({ action: 'upsert', car: { encar_id: '../x' } }, TOKEN, d)).status, 400);
});

// 신청 종류
const NOW = Date.parse('2026-12-14T05:00:00Z');
function leadDeps() {
  const rows = []; const sent = []; const files = [];
  return {
    rows, sent, files,
    now: () => NOW, salt: 's',
    db: {
      getSettings: async () => ({ sms_enabled: true, sms_recipients: ['01011112222'], sms_format: 'short', dedupe_hours: 0, ip_per_hour: 50, daily_cap: 30 }),
      getCarName: async () => null, getUsedName: async (id) => (id === '33333333-3333-3333-3333-333333333333' ? '현대 그랜저' : null),
      countByIp: async () => 0, countSentByPhone: async () => 0, countSentSince: async () => 0,
      insertLead: async (r) => { rows.push({ ...r, id: String(rows.length) }); return rows.at(-1); },
      updateLead: async (id, p) => Object.assign(rows.find((x) => x.id === id), p),
      queueSms: async (m) => { sent.push({ ...m, text: m.body }); }
    },
    storage: { upload: async (b, path) => { files.push(b + '/' + path); return path; } }
  };
}
const base = { name: '김민수', phone: '010-1234-5678', agree: true, elapsed_ms: 9000 };

test('셀프견적: 조건이 문자에 들어감, 기본 상담은 새 칸을 안 보냄', async () => {
  const d = leadDeps();
  await handleLead({ ...base, kind: 'self', car_name: '쏘렌토', detail: { term: '60개월', deposit: '선수금 10%', monthly: 450000 } }, 'ip', d);
  assert.equal(d.rows[0].kind, 'self'); assert.equal(d.rows[0].detail.monthly, 450000);
  assert.match(d.sent[0].text, /^\[셀프견적\] 김민수/);
  await handleLead({ ...base, phone: '010-2222-3333' }, 'ip', d);
  assert.equal('kind' in d.rows[1], false); assert.equal('detail' in d.rows[1], false);
});

test('견적검증: 사진 필수, 비공개 보관함에 저장', async () => {
  const d = leadDeps();
  assert.equal((await handleLead({ ...base, kind: 'verify' }, 'ip', d)).status, 400);
  assert.equal((await handleLead({ ...base, kind: 'verify', files: [{ data: Buffer.from('GIF89a').toString('base64') }] }, 'ip', d)).status, 400);
  const out = await handleLead({ ...base, kind: 'verify', files: [{ data: JPG }, { data: JPG }] }, 'ip', d);
  assert.equal(out.status, 200);
  assert.equal(d.rows[0].attachments.length, 2); assert.match(d.files[0], /^quote-docs\/2026-12-14\//);
  assert.match(d.sent[0].text, /^\[견적검증\]/);
});

test('중고렌트 문의: 차량 이름을 DB에서 가져옴', async () => {
  const d = leadDeps();
  await handleLead({ ...base, kind: 'used', used_car_id: '33333333-3333-3333-3333-333333333333', car_name: '아무거나' }, 'ip', d);
  assert.equal(d.rows[0].car_name, '[중고] 현대 그랜저');
});

test('목록용 작은 사진 + 판매완료 사진 정리', async () => {
  const m = mem(); const d = deps(m);
  await handleUsedSync({ action: 'upsert', car: { encar_id: '41234567', title: 'x' } }, TOKEN, d);
  for (const s of [1, 2, 3]) await handleUsedSync({ action: 'photo', encar_id: '41234567', seq: s, data: JPG }, TOKEN, d);
  await handleUsedSync({ action: 'thumb', encar_id: '41234567', data: JPG }, TOKEN, d);
  assert.match(m.rows.get('41234567').thumb, /used-photos\/41234567\/thumb\.jpg\?v=/);
  const r = await handleUsedSync({ action: 'prune', encar_id: '41234567', keep: 1 }, TOKEN, d);
  assert.equal(r.body.removed, 2);
  assert.equal(m.rows.get('41234567').photos.length, 1);
  assert.deepEqual(m.files.filter((f) => f.startsWith('DEL')), ['DEL used-photos/41234567/002.jpg', 'DEL used-photos/41234567/003.jpg']);
});

test('사용량 조회', async () => {
  const m = mem(); m.db.storageUsage = async () => ({ buckets: { 'used-photos': 123 }, db_bytes: 456 });
  const r = await handleUsedSync({ action: 'usage' }, TOKEN, deps(m));
  assert.deepEqual(r.body, { ok: true, buckets: { 'used-photos': 123 }, db_bytes: 456 });
});

test('hide/show: 중복 차량 숨김과 숨김 풀기', async () => {
  const { handleUsedSync } = await import('../netlify/lib/used.mjs');
  const patches = [];
  let car = { encar_id: '41234567', visible: true };
  const deps = { token: 'tk-0123456789abcdef', now: () => 0, db: { getUsed: async () => car, patchUsed: async (id, p) => { patches.push([id, p]); car = { ...car, ...p }; } } };
  const a = await handleUsedSync({ action: 'hide', encar_id: '41234567' }, 'tk-0123456789abcdef', deps);
  assert.equal(a.status, 200); assert.equal(car.visible, false);
  await handleUsedSync({ action: 'hide', encar_id: '41234567' }, 'tk-0123456789abcdef', deps);
  assert.equal(patches.length, 1);
  await handleUsedSync({ action: 'show', encar_id: '41234567' }, 'tk-0123456789abcdef', deps);
  assert.equal(car.visible, true);
});

test('nc_sync: SK 빠른배송 목록 → 즉시출고 추가·갱신·숨김', async () => {
  const { handleUsedSync, ncRow } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef';
  let cars = [{ sk_prod_id: 'MP0000000001', visible: true }, { sk_prod_id: 'MP0000000002', visible: true }, { sk_prod_id: 'MP0000000003', visible: false }];
  const up = [], hid = [];
  const deps = { token: T, now: () => 0, db: { listNc: async () => cars, upsertNc: async (r) => up.push(...r), hideNc: async (ids) => hid.push(...ids) } };
  const it = (id, model, maker = '기아', fuel = '휘발유') => ({ prod_id: id, maker, model, grade: 'G', fuel, monthly: 200000, term: '48', stock: 5, image: 'https://carisyou.skdirect.co.kr/a.png' });
  const out = await handleUsedSync({ action: 'nc_sync', items: [it('MP0000000001', '모닝'), it('MP0000000003', '그랜저', '현대'), it('MP0000000009', 'MODEL 3', '테슬라', '전기'), { prod_id: 'bad id' }] }, T, deps);
  assert.equal(out.status, 200);
  assert.deepEqual([out.body.added, out.body.shown, out.body.updated, out.body.hidden], [1, 1, 1, 1]);
  assert.deepEqual(hid, ['MP0000000002']);
  const tesla = up.find((r) => r.sk_prod_id === 'MP0000000009');
  assert.equal(tesla.category, '전기'); assert.equal(tesla.body_type, 'sedan'); assert.equal(tesla.instant, true);
  assert.equal(up.find((r) => r.name === '그랜저').category, '국산');
  // 이미 있던 차는 관리자가 정한 순서를 덮어쓰지 않고, 새 차만 맨 뒤 순서
  assert.equal('sort' in up.find((r) => r.sk_prod_id === 'MP0000000001'), false);
  assert.equal(tesla.sort, 10000);
  assert.equal(ncRow({ prod_id: 'MP1', model: 'x', monthly: 5 }), null);
  assert.equal(ncRow({ ...it('MP0000000010', '모닝'), image: 'https://evil.com/a.png' }).image_url, null);
  assert.ok(ncRow({ ...it('MP0000000011', '셀토스'), image: 'https://file.carisyou.com/upload/a.png' }).image_url);
  assert.ok(ncRow({ ...it('MP0000000012', '셀토스'), image: 'https://image.skrentok.com/rentok/a.png' }).image_url);
  assert.equal(ncRow({ ...it('MP0000000013', '셀토스'), image: 'https://carisyou.com.evil.io/a.png' }).image_url, null);
  const empty = await handleUsedSync({ action: 'nc_sync', items: [] }, T, deps);
  assert.equal(empty.body.skipped, true);
});

test('nc_sync: 전체 신차 + 빠른배송 구분, 직접 올린 사진은 유지, 대량 사라짐은 보류', async () => {
  const { handleUsedSync, ncRow } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef';
  const before = [{ sk_prod_id: 'MP0000000001', visible: true, image_custom: true }, { sk_prod_id: 'MP0000000002', visible: true, image_custom: false }];
  const ups = [], hid = [];
  const deps = { token: T, now: () => 0, db: { listNc: async () => before, upsertNc: async (r) => ups.push(r), hideNc: async (ids) => hid.push(...ids) } };
  const it = (id, fast, img) => ({ prod_id: id, maker: '현대', model: '그랜저', grade: '프리미엄', fuel: '하이브리드', monthly: 284600, term: '48', stock: 3, fast, image: img,
    info: { grade: '프리미엄', factory_price: 50530000, images: ['https://file.carisyou.com/a.png', 'https://evil.com/b.png'], conditions: [{ name: '약정 주행거리 조건', options: ['1만Km 이하', '', '2만Km 이하'] }, { name: '계약기간조건', options: ['', ''] }] } });
  const out = await handleUsedSync({ action: 'nc_sync', items: [it('MP0000000001', true, 'https://file.carisyou.com/x.png'), it('MP0000000002', false, null)] }, T, deps);
  assert.equal(out.body.total, 2); assert.equal(out.body.fast, 1); assert.equal(out.body.no_photo, 1);
  const flat = ups.flat();
  const a = flat.find((r) => r.sk_prod_id === 'MP0000000001'), b = flat.find((r) => r.sk_prod_id === 'MP0000000002');
  assert.equal('image_url' in a, false, '직접 올린 사진은 덮어쓰지 않음');
  assert.equal(a.instant, true); assert.equal(b.instant, false); assert.equal(b.stock, 0); assert.equal(b.badge, '');
  assert.deepEqual(a.sk_info.images, ['https://file.carisyou.com/a.png']);
  assert.deepEqual(a.sk_info.conditions, [{ name: '약정 주행거리 조건', options: ['1만Km 이하', '2만Km 이하'] }]);
  assert.equal(ncRow({ prod_id: 'MP0000000003', model: 'x', monthly: 200000 }).instant, true, 'fast 없으면 예전처럼 즉시출고');
  // 30대 중 20대가 갑자기 사라지면 내리지 않음
  const many = Array.from({ length: 30 }, (_, i) => ({ sk_prod_id: 'MP' + String(i).padStart(10, '0'), visible: true }));
  const hid2 = [];
  const deps2 = { token: T, now: () => 0, db: { listNc: async () => many, upsertNc: async () => {}, hideNc: async (ids) => hid2.push(...ids) } };
  const o2 = await handleUsedSync({ action: 'nc_sync', items: many.slice(0, 10).map((m) => it(m.sk_prod_id, true, null)) }, T, deps2);
  assert.equal(hid2.length, 0); assert.equal(o2.body.held, 20);
});

test('skInfo: 인수형 조건은 빼고 선택형만', async () => {
  const { skInfo } = await import('../netlify/lib/used.mjs');
  const i = skInfo({ conditions: [{ name: '반납조건', options: ['계약 종료 후 선택', '계약 종료 후 인수'] }, { name: '인수만', options: ['인수'] }] }, 'MP0000000001');
  assert.deepEqual(i.conditions, [{ name: '반납조건', options: ['계약 종료 후 선택'] }]);
});

test('check: 홈서버가 올린 차 중 홈페이지에 판매중으로 보이는 것', async () => {
  const { handleUsedSync } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef';
  const db = { checkUsed: async (ids) => [{ encar_id: '41000001', status: 'sale', visible: true, deleted_at: null }, { encar_id: '41000002', status: 'sold', visible: true }, { encar_id: '41000003', status: 'sale', visible: true, deleted_at: '2026-12-20' }].filter((r) => ids.includes(r.encar_id)) };
  const out = await handleUsedSync({ action: 'check', encar_ids: ['41000001', '41000002', '41000003', '41000004', 'bad'] }, T, { token: T, now: () => 0, db });
  assert.equal(out.status, 200); assert.deepEqual(out.body.shown, ['41000001']); assert.equal(out.body.total, 4);
});

test('report: 판매자별 연동 점검 숫자 저장', async () => {
  const { handleUsedSync } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef'; let saved = null;
  const db = { saveReport: async (rows) => { saved = rows; } };
  const out = await handleUsedSync({ action: 'report', rows: [{ seller_id: 'cmj10243', seller_name: '최문정', encar: 10, sale: 7, skip_rent: '2', dup: 1, missing: null, missing_ids: ['41000001', 'x'] }, { seller_id: '' }] }, T, { token: T, now: () => 0, db });
  assert.equal(out.status, 200); assert.equal(saved.length, 1);
  assert.equal(saved[0].skip_rent, 2); assert.equal(saved[0].missing, null); assert.deepEqual(saved[0].missing_ids, ['41000001']);
});

test('nc_sync: SK 연동 점검 숫자 저장', async () => {
  const { handleUsedSync } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef';
  let cars = [{ sk_prod_id: 'MP0000000001', visible: true, image_url: 'x' }, { sk_prod_id: 'MP0000000002', visible: false, deleted_at: '2026-12-20' }];
  let rep = null;
  const db = { listNc: async () => cars, upsertNc: async (rows) => { rows.forEach((r) => { const c = cars.find((x) => x.sk_prod_id === r.sk_prod_id); if (c) Object.assign(c, { ...r, visible: c.deleted_at ? false : r.visible }); else cars.push({ ...r }); }); }, hideNc: async () => {}, saveSkReport: async (r) => { rep = r; } };
  const it = (id) => ({ prod_id: id, maker: '기아', model: '모닝', grade: 'G', fuel: '휘발유', monthly: 200000, term: '48', stock: 1 });
  await handleUsedSync({ action: 'nc_sync', items: [it('MP0000000001'), it('MP0000000002'), it('MP0000000003')] }, T, { token: T, now: () => 0, db });
  assert.equal(rep.sk_total, 3); assert.equal(rep.shown, 2); assert.equal(rep.admin_deleted, 1); assert.equal(rep.added, 1); assert.equal(rep.missing, 0);
  assert.equal(rep.no_photo, 2); // SK 목록에 사진이 없어서 두 대 다 사진 없음
});

test('nc_sync: 잠금된 SK 차는 금액·조건을 덮어쓰지 않고 재고·노출만 맞춤', async () => {
  const { handleUsedSync, LOCK_FIELDS } = await import('../netlify/lib/used.mjs');
  const T = 'tk-0123456789abcdef';
  const before = [
    { sk_prod_id: 'MP0000000001', visible: true, sk_locked: true },
    { sk_prod_id: 'MP0000000002', visible: true, sk_locked: true, image_custom: true },
    { sk_prod_id: 'MP0000000003', visible: true, sk_locked: false }];
  const ups = [];
  const deps = { token: T, now: () => 0, db: { listNc: async () => before, upsertNc: async (r) => ups.push(r), hideNc: async () => {} } };
  const it = (id) => ({ prod_id: id, maker: '기아', model: '모닝', grade: '트렌디', fuel: '휘발유', monthly: 235800, term: '24', stock: 2, fast: true, image: 'https://file.carisyou.com/x.png' });
  const out = await handleUsedSync({ action: 'nc_sync', items: [it('MP0000000001'), it('MP0000000002'), it('MP0000000003')] }, T, deps);
  assert.equal(out.body.locked, 2);
  for (const g of ups) { const k = Object.keys(g[0]).sort().join(); for (const r of g) assert.equal(Object.keys(r).sort().join(), k, '한 번에 보내는 줄은 칸 구성이 같음'); }
  const flat = ups.flat(), a = flat.find((r) => r.sk_prod_id === 'MP0000000001'), b = flat.find((r) => r.sk_prod_id === 'MP0000000002'), c = flat.find((r) => r.sk_prod_id === 'MP0000000003');
  for (const k of LOCK_FIELDS) { assert.equal(k in a, false, `잠금 차 ${k} 안 덮어씀`); assert.equal(k in b, false); }
  assert.equal(a.stock, 2); assert.equal(a.instant, true); assert.equal(a.visible, true); assert.equal(a.image_url, 'https://file.carisyou.com/x.png');
  assert.equal('image_url' in b, false, '직접 고른 사진도 유지');
  assert.equal(c.monthly_price, 235800); assert.equal(c.term_text, '24개월'); assert.equal(c.deposit_text, '선수금 조건 상담');
});

test('ncRow: 홈서버가 계산한 조건(60개월·선수금 10%·연 1만km)이 오면 그대로 표시', async () => {
  const { ncRow } = await import('../netlify/lib/used.mjs');
  const r = ncRow({ prod_id: 'MP0000000685', model: '모닝', maker: '기아', monthly: 234700, term: 60, deposit_text: '선수금 10%', mileage_text: '연 1만km' });
  assert.equal(r.monthly_price, 234700); assert.equal(r.term_text, '60개월'); assert.equal(r.deposit_text, '선수금 10%'); assert.equal(r.mileage_text, '연 1만km');
  const d = ncRow({ prod_id: 'MP0000000685', model: '모닝', monthly: 150700, term: '48' });
  assert.equal(d.deposit_text, '선수금 조건 상담'); assert.equal(d.mileage_text, '주행거리 상담');
});
