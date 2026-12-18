// 중고렌트 동기화: 홈서버 엔카 수집기 → 사이트 (토큰으로만 호출 가능)
import { timingSafeEqual } from 'node:crypto';
import { clean, decodeImage } from './lead.mjs';

const ID = /^[0-9]{5,12}$/;
const int = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

// 붙여넣기 실수(앞뒤 공백·따옴표, "SITE_SYNC_TOKEN=" 같은 앞부분)는 걸러서 비교
export function normToken(v) {
  return String(v ?? '').trim().replace(/^[A-Z_]*TOKEN\s*=\s*/, '').replace(/^["']|["']$/g, '').trim();
}

export function tokenOk(given, expected) {
  given = normToken(given); expected = normToken(expected);
  if (!expected || expected.length < 16 || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function carRow(c) {
  return {
    encar_id: String(c.encar_id),
    title: clean(c.title, 80),
    manufacturer: clean(c.manufacturer, 30), model: clean(c.model, 40), grade: clean(c.grade, 60),
    year_month: clean(c.year_month, 6).replace(/[^0-9]/g, ''),
    mileage: int(c.mileage), fuel: clean(c.fuel, 20), color: clean(c.color, 20),
    monthly_fee: int(c.monthly_fee), residual_month: int(c.residual_month),
    deposit_price: int(c.deposit_price), advance_price: int(c.advance_price),
    one_line: clean(c.one_line, 120),
    // 소개글은 줄바꿈을 살림 (제어문자·링크만 제거)
    contents: String(c.contents ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/https?:\/\/\S+/gi, '').slice(0, 5000),
    encar_url: `https://fem.encar.com/cars/detail/${String(c.encar_id)}`
  };
}

// SK렌터카 다이렉트 빠른배송 신차 → 우리 신차 표(cars)의 즉시출고 차량
const DOMESTIC = /^(현대|기아|제네시스|르노|르노코리아|KGM|쌍용|쉐보레|한국GM)/;
const SEDAN = /(그랜저|쏘나타|아반떼|K3|K5|K8|K9|G70|G80|G90|모델 ?3|모델3|MODEL ?3|5시리즈|3시리즈|E-클래스|C-클래스|필랑트|SM6)/i;
// SK 차량 사진이 올라가 있는 곳 (SK 다이렉트 목록에 실제로 쓰이는 주소들)
const SK_IMG = /^https:\/\/([a-z0-9-]+\.)*(skdirect\.co\.kr|carisyou\.com|skrentok\.com)\//i;
export function ncRow(x) {
  const prod = clean(x?.prod_id, 30);
  if (!/^[A-Z0-9]{6,30}$/.test(prod)) return null;
  const monthly = int(x.monthly);
  const name = clean(x.model, 40);
  if (!name || !monthly || monthly < 10000) return null;
  const maker = clean(x.maker, 20), fuel = clean(x.fuel, 20);
  const img = String(x.image || '');
  const term = int(x.term) || 48;
  return {
    sk_prod_id: prod, source: 'skdirect',
    brand: maker, name, trim: [clean(x.grade, 40), fuel].filter(Boolean).join(' · ').slice(0, 60),
    category: /전기/.test(fuel) ? '전기' : DOMESTIC.test(maker) ? '국산' : '수입',
    monthly_price: monthly, term_text: `${term}개월`, deposit_text: '보증금 상담', mileage_text: '주행거리 상담',
    badge: '즉시출고', body_type: SEDAN.test(name) ? 'sedan' : 'suv',
    image_url: SK_IMG.test(img) ? img.slice(0, 300) : null,
    sort: 500, instant: true, stock: Math.max(0, Math.min(999, int(x.stock) || 0)), visible: true
  };
}

export function sellerRow(encarId, c) {
  const id = String(encarId ?? '');
  const seller_id = clean(c?.seller_id, 40), seller_name = clean(c?.seller_name, 40);
  if (!ID.test(id) || !(seller_id || seller_name)) return null;
  return { encar_id: id, seller_id, seller_name };
}

/**
 * actions
 *  upsert  {car:{encar_id,...}}             차량 정보 등록·수정 (판매중으로)
 *  photo   {encar_id, seq, data(base64)}     사진 1장 올리기 (seq 순서로 정렬)
 *  thumb   {encar_id, data(base64)}          목록용 작은 사진
 *  status  {encar_id, status:'sold'|'sale'}  판매완료 / 다시 판매중
 *  hide    {encar_id}                        숨김 (같은 차량번호 중복 등)
 *  show    {encar_id}                        숨김 풀기
 *  prune   {encar_id, keep:1}                판매완료 차 사진 정리 (앞 keep장만 남김)
 *  sellers {items:[{encar_id,seller_id,seller_name}]}  어느 판매자 계정 차인지 (관리자만 보임)
 *  nc_sync {items:[...]}                     SK 다이렉트 빠른배송 신차 전체 목록 → 즉시출고 (없어진 차는 숨김)
 *  list    {}                                사이트에 있는 엔카 차량 목록
 *  usage   {}                                보관함·DB 사용량 (바이트)
 */
export async function handleUsedSync(body, token, deps) {
  if (!tokenOk(token, deps.token)) return { status: 401, body: { ok: false, error: 'unauthorized' } };
  if (!body || typeof body !== 'object') return { status: 400, body: { ok: false, error: 'bad body' } };
  const now = new Date(deps.now()).toISOString();

  if (body.action === 'list') return { status: 200, body: { ok: true, cars: await deps.db.listUsed() } };
  if (body.action === 'usage') return { status: 200, body: { ok: true, ...(await deps.db.storageUsage()) } };
  if (body.action === 'sellers') {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 2000)
      .map((x) => sellerRow(x?.encar_id, x)).filter(Boolean);
    if (items.length) await deps.db.setSellers(items.map((x) => ({ ...x, updated_at: now })));
    return { status: 200, body: { ok: true, n: items.length } };
  }

  if (body.action === 'nc_sync') {
    const rows = (Array.isArray(body.items) ? body.items : []).slice(0, 500).map(ncRow).filter(Boolean);
    const seen = [...new Map(rows.map((r) => [r.sk_prod_id, r])).values()];
    // 목록이 비어 오면(SK 쪽 오류일 수 있음) 아무것도 내리지 않음
    if (!seen.length) return { status: 200, body: { ok: true, added: 0, updated: 0, hidden: 0, skipped: true } };
    const before = await deps.db.listNc();
    const had = new Set(before.filter((c) => c.visible).map((c) => c.sk_prod_id));
    const known = new Set(before.map((c) => c.sk_prod_id));
    await deps.db.upsertNc(seen.map((r) => ({ ...r, updated_at: now })));
    const ids = new Set(seen.map((r) => r.sk_prod_id));
    const gone = before.filter((c) => c.visible && !ids.has(c.sk_prod_id)).map((c) => c.sk_prod_id);
    if (gone.length) await deps.db.hideNc(gone, now);
    return { status: 200, body: { ok: true, added: seen.filter((r) => !known.has(r.sk_prod_id)).length,
      shown: seen.filter((r) => known.has(r.sk_prod_id) && !had.has(r.sk_prod_id)).length, updated: seen.filter((r) => had.has(r.sk_prod_id)).length, hidden: gone.length } };
  }

  const encarId = String(body.encar_id ?? body.car?.encar_id ?? '');
  if (!ID.test(encarId)) return { status: 400, body: { ok: false, error: 'encar_id' } };

  if (body.action === 'upsert') {
    const row = { ...carRow({ ...body.car, encar_id: encarId }), status: 'sale', sold_at: null, updated_at: now };
    const out = await deps.db.upsertUsed(row);
    const sr = sellerRow(encarId, body.car);
    if (sr) { try { await deps.db.setSellers([{ ...sr, updated_at: now }]); } catch { /* 판매자 표시 실패가 등록을 막지 않음 */ } }
    return { status: 200, body: { ok: true, id: out?.id } };
  }

  if (body.action === 'photo') {
    const seq = int(body.seq);
    if (seq === null || seq < 0 || seq > 99) return { status: 400, body: { ok: false, error: 'seq' } };
    const img = decodeImage({ data: body.data });
    if (!img) return { status: 400, body: { ok: false, error: 'image' } };
    const car = await deps.db.getUsed(encarId);
    if (!car) return { status: 404, body: { ok: false, error: 'upsert first' } };
    const url = await deps.storage.upload('used-photos', `${encarId}/${String(seq).padStart(3, '0')}.${img.ext}`, img.buf, img.type);
    const photos = [...new Set([...(body.reset ? [] : car.photos || []), url])].sort();
    await deps.db.patchUsed(encarId, { photos, updated_at: now });
    return { status: 200, body: { ok: true, photos: photos.length } };
  }

  if (body.action === 'thumb') {
    const img = decodeImage({ data: body.data });
    if (!img) return { status: 400, body: { ok: false, error: 'image' } };
    const car = await deps.db.getUsed(encarId);
    if (!car) return { status: 404, body: { ok: false, error: 'upsert first' } };
    const url = await deps.storage.upload('used-photos', `${encarId}/thumb.${img.ext}`, img.buf, img.type);
    await deps.db.patchUsed(encarId, { thumb: url + '?v=' + Date.parse(now), updated_at: now });
    return { status: 200, body: { ok: true } };
  }

  if (body.action === 'prune') {
    const car = await deps.db.getUsed(encarId);
    if (!car) return { status: 200, body: { ok: true, skipped: true } };
    const keep = Math.max(1, Math.min(5, int(body.keep) || 1));
    const photos = car.photos || [];
    const drop = photos.slice(keep);
    const marker = '/object/public/used-photos/';
    const paths = drop.map((u) => (u.includes(marker) ? u.split(marker)[1].split('?')[0] : null)).filter(Boolean);
    if (paths.length) await deps.storage.remove('used-photos', paths);
    await deps.db.patchUsed(encarId, { photos: photos.slice(0, keep), updated_at: now });
    return { status: 200, body: { ok: true, removed: paths.length } };
  }

  if (body.action === 'status') {
    const st = body.status === 'sold' ? 'sold' : body.status === 'sale' ? 'sale' : null;
    if (!st) return { status: 400, body: { ok: false, error: 'status' } };
    const car = await deps.db.getUsed(encarId);
    if (!car) return { status: 200, body: { ok: true, skipped: true } };
    if (car.status !== st) await deps.db.patchUsed(encarId, { status: st, sold_at: st === 'sold' ? now : null, updated_at: now });
    return { status: 200, body: { ok: true } };
  }
  if (body.action === 'hide' || body.action === 'show') {
    const car = await deps.db.getUsed(encarId);
    if (!car) return { status: 200, body: { ok: true, skipped: true } };
    const visible = body.action === 'show';
    if (car.visible !== visible) await deps.db.patchUsed(encarId, { visible, updated_at: now });
    return { status: 200, body: { ok: true } };
  }
  return { status: 400, body: { ok: false, error: 'action' } };
}
