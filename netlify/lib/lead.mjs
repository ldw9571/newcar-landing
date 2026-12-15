// 상담 신청 처리 로직 (테스트할 수 있도록 DB·문자 발송을 바깥에서 넣어 줌)
import { createHash } from 'node:crypto';

export const CUSTOMER_TYPES = ['개인', '개인사업자', '법인'];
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

export function buildSmsText(lead, format) {
  const tel = fmtPhone(lead.phone);
  if (format === 'long') {
    return ['[상담신청]', `이름: ${lead.name}`, `연락처: ${tel}`, `구분: ${lead.customer_type}`, `차종: ${lead.car_name}`, lead.memo ? `문의: ${lead.memo}` : ''].filter(Boolean).join('\n');
  }
  let car = lead.car_name === '상담 후 결정' ? '' : lead.car_name;
  let text = `[상담] ${lead.name} ${tel} ${car}`.trim();
  while (smsBytes(text) > 90 && car.length) { car = car.slice(0, -1); text = `[상담] ${lead.name} ${tel} ${car}`.trim(); }
  return text;
}

export function validate(body) {
  const name = clean(body.name, 20);
  const phone = normPhone(body.phone);
  if (!name) return { error: '이름을 입력해 주세요.' };
  if (!/^01[016789]\d{7,8}$/.test(phone)) return { error: '휴대폰 번호를 정확히 입력해 주세요.' };
  if (body.agree !== true) return { error: '개인정보 수집·이용에 동의해 주세요.' };
  const customer_type = CUSTOMER_TYPES.includes(body.customer_type) ? body.customer_type : '개인';
  const car_id = UUID.test(String(body.car_id || '')) ? String(body.car_id) : null;
  return { lead: { name, phone, customer_type, car_id, car_name: clean(body.car_name, 40) || '상담 후 결정', memo: clean(body.memo, 200) } };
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
    await deps.sendSms({ recipients: to, text: ALERT_TEXT[type](s, extra) });
  } catch (e) { console.error('alert failed', type, e && e.message); }
}

/**
 * deps: {
 *   now: () => ms, salt: string,
 *   db: { getSettings, getCarName(id), countByIp(hash, sinceIso), countSentByPhone(phone, sinceIso), countSentSince(sinceIso), insertLead(row) -> {id}, updateLead(id, patch) },
 *   sendSms: async ({ recipients, text }) => { ok: boolean, error?: string }
 * }
 * 반환: { status, body }
 */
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
    if (ipCount < s.ip_per_hour * 3) await deps.db.insertLead({ ...lead, ip_hash, sms_status: 'blocked_ip' });
    await notify('blocked_ip', s, deps, now);
    return { status: 429, body: { ok: false, message: '신청이 너무 많습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.' } };
  }

  if (lead.car_id) {
    const realName = await deps.db.getCarName(lead.car_id);
    if (realName) lead.car_name = realName; else lead.car_id = null;
  }

  // 먼저 저장 → 문자 실패해도 신청은 남음
  const saved = await deps.db.insertLead({ ...lead, ip_hash, sms_status: 'pending' });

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
      const r = await deps.sendSms({ recipients, text: buildSmsText(lead, s.sms_format) });
      sms_status = r.ok ? 'sent' : 'failed';
      if (!r.ok) sms_error = String(r.error || 'unknown').slice(0, 300);
    } catch (e) {
      sms_status = 'failed'; sms_error = String(e && e.message || e).slice(0, 300);
    }
  }
  await deps.db.updateLead(saved.id, { sms_status, sms_error });
  if (sms_status === 'skipped_cap') await notify('skipped_cap', s, deps, now);
  if (sms_status === 'failed') await notify('sms_failed', s, deps, now, sms_error);
  return { status: 200, body: { ok: true } };
}
