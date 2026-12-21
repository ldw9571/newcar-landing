// 상담 신청 처리 로직 (테스트할 수 있도록 DB·문자 발송을 바깥에서 넣어 줌)
import { createHash } from 'node:crypto';

export const CUSTOMER_TYPES = ['개인', '개인사업자', '법인'];
export const KINDS = { quote: '상담', self: '셀프견적', verify: '견적검증', used: '중고렌트' };
const MAX_FILES = 3, MAX_FILE_BYTES = 3 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR = 3600 * 1000;
const MIN_FILL_MS = 3000;

export function clean(s, max) {
  return String(s ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function normPhone(v) { return String(v ?? '').replace(/[^0-9]/g, ''); }
export function fmtPhone(d) { return d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3'); }
export function hashIp(ip, salt) { return createHash('sha256').update(String(salt) + '|' + String(ip || '')).digest('hex').slice(0, 32); }

// 한국 날짜 기준 오늘 0시 (UTC ISO)
export function kstDayStart(nowMs) {
  const k = nowMs + 9 * HOUR;
  return new Date(k - (k % (24 * HOUR)) - 9 * HOUR).toISOString();
}

// 문자 바이트 수 (한글 2, 그 외 1) — 90바이트 넘으면 장문(LMS)으로 과금됨
export function smsBytes(s) { let n = 0; for (const ch of s) n += ch.charCodeAt(0) > 127 ? 2 : 1; return n; }

function detailText(lead) {
  const d = lead.detail || {};
  if (lead.kind === 'self') return [d.term, d.deposit, d.mileage, d.monthly ? `월 ${Number(d.monthly).toLocaleString('ko-KR')}원` : ''].filter(Boolean).join(' · ');
  if (lead.kind === 'quote' || !lead.kind) return [d.term, d.deposit, d.mileage].filter(Boolean).join(' · ');
  if (lead.kind === 'verify') return `견적서 사진 ${lead.attachments?.length || 0}장`;
  return '';
}

export function buildSmsText(lead, format) {
  const tel = fmtPhone(lead.phone);
  const tag = KINDS[lead.kind] || '상담';
  const det = detailText(lead);
  if (format === 'long') {
    return [`[${tag}신청]`, `이름: ${lead.name}`, `연락처: ${tel}`, `구분: ${lead.customer_type}`, `차종: ${lead.car_name}`, det ? `조건: ${det}` : '', lead.memo ? `문의: ${lead.memo}` : ''].filter(Boolean).join('\n');
  }
  let car = lead.car_name === '상담 후 결정' ? '' : lead.car_name;
  // 짧은 문자(90바이트): 고른 조건은 줄여서 붙임 (60개월 선10% 1만km). 넘치면 차 이름부터 줄이고, 그래도 넘치면 조건은 뺌
  const d = lead.detail || {};
  let cond = (lead.kind === 'quote' || !lead.kind) ? [d.term, d.deposit && d.deposit.replace('선수금 ', '선'), d.mileage && d.mileage.replace('연 ', '')].filter(Boolean).join(' ') : '';
  const mk = () => [`[${tag}] ${lead.name} ${tel}`, car, cond].filter(Boolean).join(' ').trim();
  let text = mk();
  while (smsBytes(text) > 90 && car.length) { car = car.slice(0, -1); text = mk(); }
  if (smsBytes(text) > 90) { cond = ''; car = lead.car_name === '상담 후 결정' ? '' : lead.car_name; text = mk(); while (smsBytes(text) > 90 && car.length) { car = car.slice(0, -1); text = mk(); } }
  return text;
}

// 견적서 사진: base64 → 바이트, 형식(jpg/png/webp)을 파일 앞부분으로 확인
export function decodeImage(f) {
  if (!f || typeof f.data !== 'string') return null;
  const b64 = f.data.replace(/^data:[^,]*,/, '');
  if (b64.length > MAX_FILE_BYTES * 1.4) return null;
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length || buf.length > MAX_FILE_BYTES) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return { buf, type: 'image/jpeg', ext: 'jpg' };
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return { buf, type: 'image/png', ext: 'png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { buf, type: 'image/webp', ext: 'webp' };
  return null;
}

const SOURCES = ['naver_ad', 'naver', 'google', 'daum', 'kakao', 'instagram', 'youtube', 'direct', 'other'];

export function validate(body) {
  const name = clean(body.name, 20);
  const phone = normPhone(body.phone);
  if (!name) return { error: '이름을 입력해 주세요.' };
  if (!/^01[016789]\d{7,8}$/.test(phone)) return { error: '휴대폰 번호를 정확히 입력해 주세요.' };
  if (body.agree !== true) return { error: '개인정보 수집·이용에 동의해 주세요.' };
  const customer_type = CUSTOMER_TYPES.includes(body.customer_type) ? body.customer_type : '개인';
  const car_id = UUID.test(String(body.car_id || '')) ? String(body.car_id) : null;
  const kind = KINDS[body.kind] ? body.kind : 'quote';
  const used_car_id = kind === 'used' && UUID.test(String(body.used_car_id || '')) ? String(body.used_car_id) : null;
  let detail = {};
  if (kind === 'quote' && body.detail && typeof body.detail === 'object') {
    // 견적 신청에서 고른 조건 (선택): 계약 기간 · 선수금 · 연 주행거리
    for (const k of ['term', 'deposit', 'mileage']) { const v = clean(body.detail[k], 20); if (v) detail[k] = v; }
  }
  if (kind === 'self' && body.detail && typeof body.detail === 'object') {
    detail = { term: clean(body.detail.term, 20), deposit: clean(body.detail.deposit, 30), mileage: clean(body.detail.mileage, 20) };
    const m = Number(body.detail.monthly); if (Number.isFinite(m) && m > 0 && m < 1e8) detail.monthly = Math.round(m);
  }
  let files = [];
  if (kind === 'verify') {
    files = (Array.isArray(body.files) ? body.files : []).slice(0, MAX_FILES).map(decodeImage);
    if (!files.length) return { error: '견적서 사진을 1장 이상 올려 주세요.' };
    if (files.some((f) => !f)) return { error: '사진은 jpg·png 형식, 3MB 이하로 올려 주세요.' };
  }
  // 유입 경로 (분석용): 정해진 값만, 키워드·첫 페이지는 짧게
  const source = SOURCES.includes(body.source) ? body.source : '';
  const keyword = clean(body.keyword, 40), landing = clean(body.landing, 60).split(/[?#]/)[0].replace(/[^a-zA-Z0-9/._-]/g, '');
  return { lead: { kind, name, phone, customer_type, car_id, used_car_id, detail, car_name: clean(body.car_name, 40) || '상담 후 결정', memo: clean(body.memo, 200), source, keyword, landing }, files };
}

// 한국 날짜 'YYYY-MM-DD'
export function kstDate(nowMs) { return new Date(nowMs + 9 * HOUR).toISOString().slice(0, 10); }

export const ALERT_TEXT = {
  blocked_ip: (s) => `[홈페이지 알림] 같은 IP에서 신청이 반복돼 차단 중이에요(1시간 ${s.ip_per_hour}건 초과). 상담 목록 '차단' 확인`,
  skipped_cap: (s) => `[홈페이지 알림] 오늘 상담 문자 상한 ${s.daily_cap}건에 도달해 문자를 멈췄어요. 신청은 계속 저장돼요`,
  sms_failed: (s, err) => `[홈페이지 알림] 상담 문자 발송 실패. 솔라피 잔액·설정 확인 필요 (${String(err || '').slice(0, 30)})`
};

// 악용 방지에 걸리면 개발자에게 알림 문자 (종류별로 하루 1번만, DB에서 원자적으로 선점)
async function notify(type, s, deps, now, extra) {
  try {
    if (s.alert_enabled === false || !deps.db.claimAlert) return;
    const to = (s.alert_recipients || []).map(normPhone).filter((p) => /^01\d{8,9}$|^0\d{8,10}$/.test(p));
    if (!to.length) return;
    if (!(await deps.db.claimAlert(type, kstDate(now)))) return;
    await deps.db.queueSms({ kind: 'alert', recipients: to, body: ALERT_TEXT[type](s, extra) });
  } catch (e) { console.error('alert failed', type, e && e.message); }
}

/**
 * deps: {
 *   now: () => ms, salt: string,
 *   db: { getSettings, getCarName(id), countByIp(hash, sinceIso), countSentByPhone(phone, sinceIso), countSentSince(sinceIso), insertLead(row) -> {id}, updateLead(id, patch),
 *         queueSms({ lead_id?, kind, recipients, body }) }
 * }
 * 문자는 여기서 직접 보내지 않고 "보낼 문자 목록(sms_outbox)"에 넣음 → 홈서버가 가져가서 솔라피로 발송
 * (솔라피 문자 키는 고정 IP만 허용하는데 Netlify는 IP가 계속 바뀜)
 * 반환: { status, body }
 */
// DB에 넣을 행: 기본 상담이면 새 칸(009 SQL)을 빼서, SQL을 아직 안 돌린 DB에서도 동작
// 분석용 칸(017)이 아직 없는 DB여도 신청은 받도록: 실패하면 그 칸만 빼고 다시 저장
async function insertSafe(db, row) {
  try { return await db.insertLead(row); } catch (e) {
    if (!/source|keyword|landing|column/i.test(String(e && e.message || e))) throw e;
    const { source, keyword, landing, ...base } = row;
    return db.insertLead(base);
  }
}

function rowOf(lead) {
  const r = { ...lead };
  if (r.kind === 'quote') { delete r.kind; if (!Object.keys(r.detail || {}).length) delete r.detail; delete r.attachments; delete r.used_car_id; }
  else { if (!r.used_car_id) delete r.used_car_id; if (!r.attachments?.length) delete r.attachments; }
  return r;
}

export async function handleLead(body, ip, deps) {
  if (!body || typeof body !== 'object') return { status: 400, body: { ok: false, message: '잘못된 요청입니다.' } };

  // 봇 차단: 숨은 칸이 채워졌거나 너무 빨리 제출 → 성공처럼 보이게 하고 아무것도 안 함
  if (clean(body.company, 50) || Number(body.elapsed_ms) < MIN_FILL_MS) return { status: 200, body: { ok: true } };

  const v = validate(body);
  if (v.error) return { status: 400, body: { ok: false, message: v.error } };
  const lead = v.lead;

  const now = deps.now();
  const s = await deps.db.getSettings();
  const ip_hash = hashIp(ip, deps.salt);

  // 같은 IP 제한 (1시간 기준)
  const ipCount = await deps.db.countByIp(ip_hash, new Date(now - HOUR).toISOString());
  if (ipCount >= s.ip_per_hour) {
    // 기록은 상한의 3배까지만 남김 (DB가 장난 신청으로 가득 차지 않게)
    if (ipCount < s.ip_per_hour * 3) await insertSafe(deps.db, { ...rowOf(lead), ip_hash, sms_status: 'blocked_ip' });
    await notify('blocked_ip', s, deps, now);
    return { status: 429, body: { ok: false, message: '신청이 너무 많습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.' } };
  }

  if (lead.car_id) {
    const realName = await deps.db.getCarName(lead.car_id);
    if (realName) lead.car_name = realName; else lead.car_id = null;
  }
  if (lead.used_car_id && deps.db.getUsedName) {
    const usedName = await deps.db.getUsedName(lead.used_car_id);
    if (usedName) lead.car_name = '[중고] ' + usedName; else lead.used_car_id = null;
  }
  // 견적서 사진은 비공개 보관함에 먼저 올림 (실패해도 신청은 받음)
  lead.attachments = [];
  if (v.files?.length && deps.storage) {
    const day = kstDate(now);
    for (const f of v.files) {
      const path = `${day}/${ip_hash.slice(0, 8)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${f.ext}`;
      try { await deps.storage.upload('quote-docs', path, f.buf, f.type); lead.attachments.push(path); }
      catch (e) { console.error('upload failed', e && e.message); }
    }
    if (!lead.attachments.length) lead.memo = (lead.memo + ' (견적서 사진 저장 실패 — 전화로 받아 주세요)').trim();
  }

  // 먼저 저장 → 문자 실패해도 신청은 남음
  const sms_body = buildSmsText(lead, s.sms_format);
  const saved = await insertSafe(deps.db, { ...rowOf(lead), ip_hash, sms_status: 'pending', sms_body });

  let sms_status, sms_error = null;
  const recipients = (s.sms_recipients || []).map(normPhone).filter((p) => /^01\d{8,9}$|^0\d{8,10}$/.test(p));
  if (!s.sms_enabled || !recipients.length) {
    sms_status = 'disabled';
  } else if (s.dedupe_hours > 0 && (await deps.db.countSentByPhone(lead.phone, new Date(now - s.dedupe_hours * HOUR).toISOString())) > 0) {
    sms_status = 'skipped_dup';
  } else if ((await deps.db.countSentSince(kstDayStart(now))) >= s.daily_cap) {
    sms_status = 'skipped_cap';
  } else {
    try {
      await deps.db.queueSms({ lead_id: saved.id, kind: 'lead', recipients, body: sms_body });
      sms_status = 'queued';
    } catch (e) {
      sms_status = 'failed'; sms_error = ('발송 목록 저장 실패: ' + String(e && e.message || e)).slice(0, 300);
    }
  }
  await deps.db.updateLead(saved.id, { sms_status, sms_error });
  if (sms_status === 'skipped_cap') await notify('skipped_cap', s, deps, now);
  return { status: 200, body: { ok: true } };
}
