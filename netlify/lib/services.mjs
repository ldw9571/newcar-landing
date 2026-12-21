// 실제 Supabase(REST)와 솔라피 연결
import { createHmac, randomBytes } from 'node:crypto';

// Supabase 보관함(Storage) 올리기 — 같은 경로면 덮어씀
export function supabaseStorage(url, serviceKey, fetchImpl = fetch) {
  const base = url.replace(/\/$/, '') + '/storage/v1/';
  const headers = { apikey: serviceKey };
  if (!String(serviceKey).startsWith('sb_')) headers.Authorization = `Bearer ${serviceKey}`;
  return {
    async upload(bucket, path, bytes, contentType) {
      const r = await fetchImpl(`${base}object/${bucket}/${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': contentType, 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' }, body: bytes });
      if (!r.ok) throw new Error(`Storage ${r.status}: ${(await r.text()).slice(0, 200)}`);
      return `${base}object/public/${bucket}/${path}`;
    },
    async remove(bucket, paths) {
      if (!paths.length) return;
      const r = await fetchImpl(`${base}object/${bucket}`, { method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
      if (!r.ok) throw new Error(`Storage ${r.status}: ${(await r.text()).slice(0, 200)}`);
    }
  };
}

export function supabaseDb(url, serviceKey, fetchImpl = fetch) {
  const base = url.replace(/\/$/, '') + '/rest/v1/';
  // 새 키(sb_secret_…)는 apikey 헤더만, 예전 service_role(JWT)은 Authorization도 함께 보냄
  const headers = { apikey: serviceKey, 'Content-Type': 'application/json' };
  if (!String(serviceKey).startsWith('sb_')) headers.Authorization = `Bearer ${serviceKey}`;
  const q = encodeURIComponent;

  async function req(path, init = {}) {
    const r = await fetchImpl(base + path, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`DB ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r;
  }
  async function count(filter) {
    const r = await req(`leads?select=id&${filter}&limit=1`, { headers: { Prefer: 'count=exact' } });
    const range = r.headers.get('content-range') || '*/0';
    return Number(range.split('/')[1]) || 0;
  }
  return {
    async getSettings() {
      const r = await req('settings?id=eq.1&select=*');
      const [row] = await r.json();
      return row || { sms_enabled: false, sms_recipients: [], sms_format: 'short', dedupe_hours: 24, ip_per_hour: 3, daily_cap: 30 };
    },
    async getCarName(id) {
      const r = await req(`cars?id=eq.${q(id)}&select=brand,name`);
      const [row] = await r.json();
      return row ? `${row.brand ? row.brand + ' ' : ''}${row.name}` : null;
    },
    async getUsedName(id) {
      const r = await req(`used_cars?id=eq.${q(id)}&select=title`);
      const [row] = await r.json();
      return row ? row.title : null;
    },
    // 중고렌트 (수집기 연동)
    async upsertUsed(row) {
      const r = await req('used_cars?on_conflict=encar_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row) });
      const [out] = await r.json(); return out;
    },
    async setSellers(items) {
      await req('used_car_sellers?on_conflict=encar_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(items) });
    },
    async getUsed(encarId) {
      const r = await req(`used_cars?encar_id=eq.${q(encarId)}&select=*`);
      const [row] = await r.json(); return row || null;
    },
    async patchUsed(encarId, patch) {
      await req(`used_cars?encar_id=eq.${q(encarId)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    },
    // SK 다이렉트 즉시출고 (홈서버 연동)
    async saveSkReport(row) {
      await req('sk_report?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
    },
    async saveReport(rows) {
      await req('sync_report?on_conflict=seller_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
      await req(`sync_report?seller_id=not.in.(${rows.map((r) => q(r.seller_id)).join(',')})`, { method: 'DELETE' });
    },
    async checkUsed(ids) { // 200개씩 나눠서 (주소 길이 제한)
      const out = [];
      for (let i = 0; i < ids.length; i += 200) {
        const part = ids.slice(i, i + 200);
        const r = await req(`used_cars?select=encar_id,status,visible,deleted_at&encar_id=in.(${part.map(q).join(',')})`);
        out.push(...(await r.json()));
      }
      return out;
    },
    async listNc() {
      let r;
      try { r = await req('cars?select=sk_prod_id,visible,image_custom,image_url,deleted_at,sk_locked&sk_prod_id=not.is.null&limit=2000'); }
      catch {
        try { r = await req('cars?select=sk_prod_id,visible,image_custom,image_url,deleted_at&sk_prod_id=not.is.null&limit=2000'); } // 027 전 DB
        catch { r = await req('cars?select=sk_prod_id,visible,image_custom,image_url&sk_prod_id=not.is.null&limit=2000'); } // 025 전 DB
      }
      return r.json();
    },
    async upsertNc(rows) {
      await req('cars?on_conflict=sk_prod_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
    },
    async hideNc(ids, now) {
      await req(`cars?sk_prod_id=in.(${ids.map(q).join(',')})`, { method: 'PATCH', body: JSON.stringify({ visible: false, instant: false, stock: 0, updated_at: now }) });
    },
    async storageUsage() {
      const r = await req('rpc/storage_usage', { method: 'POST', body: '{}' });
      return r.json();
    },
    async listUsed() {
      const r = await req('used_cars?select=encar_id,status,photos&encar_id=not.is.null&limit=2000');
      return r.json();
    },
    countByIp: (hash, since) => count(`ip_hash=eq.${q(hash)}&created_at=gte.${q(since)}`),
    // 보냄 + 보낼 예정(홈서버 대기) 모두 "보낸 것"으로 셈
    countSentByPhone: (phone, since) => count(`phone=eq.${q(phone)}&sms_status=in.(sent,queued)&created_at=gte.${q(since)}`),
    countSentSince: (since) => count(`sms_status=in.(sent,queued)&created_at=gte.${q(since)}`),
    async queueSms({ lead_id = null, kind = 'lead', recipients, body }) {
      await req('sms_outbox', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lead_id, kind, recipients, body }) });
    },
    async insertLead(row) {
      const r = await req('leads', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
      const [out] = await r.json();
      return out;
    },
    // 오늘 이 종류의 알림을 아직 안 보냈으면 true (DB 함수가 한 번에 기록까지 함)
    async claimAlert(type, day) {
      const r = await fetchImpl(base + 'rpc/claim_alert', { method: 'POST', headers, body: JSON.stringify({ p_type: type, p_day: day }) });
      if (!r.ok) return false;
      return (await r.json()) === true;
    },
    async updateLead(id, patch) {
      await req(`leads?id=eq.${q(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    }
  };
}

// 솔라피 인증 헤더: HMAC-SHA256(date + salt, apiSecret)
export function solapiAuth(apiKey, apiSecret, date = new Date().toISOString(), salt = randomBytes(16).toString('hex')) {
  const signature = createHmac('sha256', apiSecret).update(date + salt).digest('hex');
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`;
}

export function solapiSender({ apiKey, apiSecret, from }, fetchImpl = fetch) {
  return async ({ recipients, text }) => {
    if (!apiKey || !apiSecret || !from) return { ok: false, error: '솔라피 설정(키/발신번호)이 비어 있음' };
    const messages = recipients.map((to) => ({ to, from: from.replace(/[^0-9]/g, ''), text, ...(text.includes('\n') ? { subject: '상담 신청' } : {}) }));
    const r = await fetchImpl('https://api.solapi.com/messages/v4/send-many/detail', {
      method: 'POST',
      headers: { Authorization: solapiAuth(apiKey, apiSecret), 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages })
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: `${r.status} ${body.errorCode || ''} ${body.errorMessage || ''}`.trim() };
    const failed = Array.isArray(body.failedMessageList) ? body.failedMessageList : [];
    if (failed.length >= messages.length) return { ok: false, error: failed.map((f) => `${f.to}: ${f.statusMessage || f.statusCode}`).join(', ') };
    return { ok: true };
  };
}
