// 실행: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleLead, buildSmsText, smsBytes, kstDayStart, kstDate, clean } from '../netlify/lib/lead.mjs';
import { solapiAuth, solapiSender, supabaseDb } from '../netlify/lib/services.mjs';
import { createHmac } from 'node:crypto';

const NOW = Date.parse('2026-12-14T05:00:00Z'); // 한국 14:00

function memDb(settings = {}) {
  const rows = [];
  let n = 0;
  const s = { sms_enabled: true, sms_recipients: ['010-1111-2222'], sms_format: 'short', dedupe_hours: 24, ip_per_hour: 3, daily_cap: 30, ...settings };
  return {
    rows,
    getSettings: async () => s,
    getCarName: async (id) => (id === '11111111-1111-1111-1111-111111111111' ? 'KIA 쏘렌토 하이브리드' : null),
    countByIp: async (h, since) => rows.filter((r) => r.ip_hash === h && r.created_at >= since).length,
    countSentByPhone: async (p, since) => rows.filter((r) => r.phone === p && ['sent', 'queued'].includes(r.sms_status) && r.created_at >= since).length,
    countSentSince: async (since) => rows.filter((r) => ['sent', 'queued'].includes(r.sms_status) && r.created_at >= since).length,
    sent: [],
    queueFail: null,
    async queueSms(m) { if (this.queueFail) throw new Error(this.queueFail); this.sent.push({ ...m, text: m.body }); },
    insertLead: async (row) => { const r = { ...row, id: String(++n), created_at: new Date(NOW).toISOString() }; rows.push(r); return r; },
    updateLead: async (id, patch) => Object.assign(rows.find((r) => r.id === id), patch)
  };
}
function deps(db) {
  return { sent: db.sent, now: () => NOW, salt: 's', db };
}
const ok = (o = {}) => ({ name: '김민수', phone: '010-1234-5678', customer_type: '개인', car_id: '', car_name: '상담 후 결정', memo: '', company: '', elapsed_ms: 8000, agree: true, ...o });

test('정상 신청: 저장 후 보낼 문자 목록에 넣음 (홈서버가 발송)', async () => {
  const db = memDb(); const d = deps(db);
  const out = await handleLead(ok(), '1.2.3.4', d);
  assert.equal(out.status, 200); assert.equal(out.body.ok, true);
  assert.equal(db.rows.length, 1); assert.equal(db.rows[0].sms_status, 'queued');
  assert.equal(db.rows[0].sms_body, '[상담] 김민수 010-1234-5678'); assert.equal(d.sent[0].lead_id, '1'); assert.equal(d.sent[0].kind, 'lead');
  assert.equal(d.sent[0].text, '[상담] 김민수 010-1234-5678');
  assert.deepEqual(d.sent[0].recipients, ['01011112222']);
});

test('허니팟·너무 빠른 제출은 조용히 무시', async () => {
  const db = memDb(); const d = deps(db);
  assert.equal((await handleLead(ok({ company: 'x' }), 'ip', d)).body.ok, true);
  assert.equal((await handleLead(ok({ elapsed_ms: 500 }), 'ip', d)).body.ok, true);
  assert.equal(db.rows.length, 0); assert.equal(d.sent.length, 0);
});

test('검증: 번호 형식, 동의', async () => {
  const d = deps(memDb());
  assert.equal((await handleLead(ok({ phone: '02-123-4567' }), 'ip', d)).status, 400);
  assert.equal((await handleLead(ok({ agree: false }), 'ip', d)).status, 400);
  assert.equal((await handleLead(ok({ name: '   ' }), 'ip', d)).status, 400);
});

test('같은 연락처 24시간 안 재신청 → 저장은 하고 문자는 생략', async () => {
  const db = memDb(); const d = deps(db);
  await handleLead(ok(), 'a', d);
  await handleLead(ok(), 'b', d);
  assert.deepEqual(db.rows.map((r) => r.sms_status), ['queued', 'skipped_dup']);
  assert.equal(d.sent.length, 1);
});

test('같은 IP 1시간 3건 초과 → 4번째부터 거절', async () => {
  const db = memDb(); const d = deps(db);
  for (let i = 0; i < 3; i++) assert.equal((await handleLead(ok({ phone: `010-0000-000${i}` }), 'same', d)).status, 200);
  const out = await handleLead(ok({ phone: '010-0000-0009' }), 'same', d);
  assert.equal(out.status, 429);
  assert.equal(db.rows.at(-1).sms_status, 'blocked_ip');
  // 상한의 3배를 넘으면 기록도 안 남김
  for (let i = 0; i < 10; i++) await handleLead(ok({ phone: '010-0000-0009' }), 'same', d);
  assert.equal(db.rows.length, 9);
});

test('하루 상한 넘으면 문자 생략', async () => {
  const db = memDb({ daily_cap: 1, ip_per_hour: 100 }); const d = deps(db);
  await handleLead(ok({ phone: '010-1000-0001' }), 'x', d);
  await handleLead(ok({ phone: '010-1000-0002' }), 'x', d);
  assert.deepEqual(db.rows.map((r) => r.sms_status), ['queued', 'skipped_cap']);
});

test('알림 꺼짐 / 받는 번호 없음 → disabled', async () => {
  const db = memDb({ sms_enabled: false }); await handleLead(ok(), 'x', deps(db));
  const db2 = memDb({ sms_recipients: [] }); await handleLead(ok(), 'x', deps(db2));
  assert.equal(db.rows[0].sms_status, 'disabled'); assert.equal(db2.rows[0].sms_status, 'disabled');
});

test('보낼 문자 목록 저장이 실패해도 신청은 저장됨', async () => {
  const db = memDb(); db.queueFail = 'DB 503'; await handleLead(ok(), 'x', deps(db));
  assert.equal(db.rows[0].sms_status, 'failed'); assert.match(db.rows[0].sms_error, /DB 503/);
  assert.equal(db.rows[0].sms_body, '[상담] 김민수 010-1234-5678');
});

test('차량 id는 DB 이름으로 바꾸고, 없는 id는 버림', async () => {
  const db = memDb({ ip_per_hour: 100, dedupe_hours: 0 }); const d = deps(db);
  await handleLead(ok({ car_id: '11111111-1111-1111-1111-111111111111', car_name: '가짜이름' }), 'x', d);
  await handleLead(ok({ car_id: '22222222-2222-2222-2222-222222222222', car_name: 'BMW' }), 'x', d);
  assert.equal(db.rows[0].car_name, 'KIA 쏘렌토 하이브리드');
  assert.equal(db.rows[1].car_id, null);
  assert.equal(d.sent[0].text, '[상담] 김민수 010-1234-5678 KIA 쏘렌토 하이브리드');
});

test('짧은 문자는 90바이트를 넘지 않음, 링크 제거', () => {
  const t = buildSmsText({ name: '가나다라마바사아자차', phone: '01012345678', car_name: '아주아주아주긴차량이름이들어간경우의테스트용이름', customer_type: '개인', memo: '' }, 'short');
  assert.ok(smsBytes(t) <= 90, t);
  assert.equal(clean('보세요 https://evil.example/x 감사', 200), '보세요 감사');
  const long = buildSmsText({ name: '김', phone: '01012345678', car_name: 'A', customer_type: '법인', memo: '문의' }, 'long');
  assert.match(long, /구분: 법인/);
});

test('한국 날짜 0시 계산', () => {
  assert.equal(kstDayStart(Date.parse('2026-12-14T05:00:00Z')), '2026-12-13T15:00:00.000Z');
  assert.equal(kstDayStart(Date.parse('2026-12-14T16:00:00Z')), '2026-12-14T15:00:00.000Z');
});

test('솔라피 서명 = HMAC(date+salt, secret)', () => {
  const h = solapiAuth('KEY', 'SECRET', '2026-12-14T00:00:00.000Z', 'abc');
  const sig = createHmac('sha256', 'SECRET').update('2026-12-14T00:00:00.000Z' + 'abc').digest('hex');
  assert.equal(h, `HMAC-SHA256 apiKey=KEY, date=2026-12-14T00:00:00.000Z, salt=abc, signature=${sig}`);
});

test('솔라피 발송 요청 형식', async () => {
  let call;
  const send = solapiSender({ apiKey: 'K', apiSecret: 'S', from: '010-9999-8888' }, async (url, init) => { call = { url, init }; return new Response(JSON.stringify({ failedMessageList: [] }), { status: 200 }); });
  const r = await send({ recipients: ['01011112222', '01033334444'], text: '[상담] 테스트' });
  assert.equal(r.ok, true);
  assert.equal(call.url, 'https://api.solapi.com/messages/v4/send-many/detail');
  const b = JSON.parse(call.init.body);
  assert.equal(b.messages.length, 2); assert.equal(b.messages[0].from, '01099998888');
});

test('Supabase 개수 세기: content-range 읽기', async () => {
  const db = supabaseDb('https://x.supabase.co', 'svc', async (url, init) => {
    assert.match(url, /leads\?select=id&sms_status=in.\(sent,queued\)/); assert.equal(init.headers.Prefer, 'count=exact');
    return new Response('[]', { status: 200, headers: { 'content-range': '0-0/7' } });
  });
  assert.equal(await db.countSentSince('2026-12-13T15:00:00.000Z'), 7);
});

function alertDb(settings) {
  const db = memDb({ alert_enabled: true, alert_recipients: ['010-9999-0000'], ...settings });
  const claimed = new Set();
  db.claimAlert = async (type, day) => { const k = type + day; if (claimed.has(k)) return false; claimed.add(k); return true; };
  return db;
}

test('악용 알림: IP 차단되면 개발자에게 하루 1번만', async () => {
  const db = alertDb(); const d = deps(db);
  for (let i = 0; i < 6; i++) await handleLead(ok({ phone: '010-1234-56' + (10 + i) }), 'same-ip', d);
  const alerts = d.sent.filter((m) => m.recipients[0] === '01099990000');
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /IP/);
});

test('악용 알림: 하루 상한 도달 알림(종류 alert), 꺼져 있으면 안 보냄', async () => {
  const db = alertDb({ daily_cap: 0 }); const d = deps(db);
  await handleLead(ok(), 'a', d); await handleLead(ok({ phone: '010-2222-3333' }), 'b', d);
  const cap = d.sent.filter((m) => /상한/.test(m.text));
  assert.equal(cap.length, 1); assert.equal(cap[0].kind, 'alert');

  const db3 = alertDb({ alert_enabled: false, daily_cap: 0 }); const d3 = deps(db3);
  await handleLead(ok(), 'a', d3);
  assert.equal(d3.sent.length, 0);
});

test('한국 날짜 문자열', () => {
  assert.equal(kstDate(Date.parse('2026-12-14T15:30:00Z')), '2026-12-15');
});

test('유입 경로(분석용)가 같이 저장되고, 017 전 DB면 그 칸만 빼고 저장', async () => {
  const db = memDb(); await handleLead(ok({ source: 'naver_ad', keyword: '쏘렌토 장기렌트', landing: '/cars.html?x=<b>' }), 'x', deps(db));
  assert.equal(db.rows[0].source, 'naver_ad'); assert.equal(db.rows[0].keyword, '쏘렌토 장기렌트'); assert.equal(db.rows[0].landing, '/cars.html');
  const db2 = memDb(); await handleLead(ok({ source: 'evil' }), 'x', deps(db2)); assert.equal(db2.rows[0].source, '');
  const db3 = memDb(); const ins = db3.insertLead;
  db3.insertLead = async (r) => { if ('source' in r) throw new Error('column "source" does not exist'); return ins(r); };
  await handleLead(ok({ source: 'naver' }), 'x', deps(db3));
  assert.equal(db3.rows.length, 1); assert.equal('source' in db3.rows[0], false); assert.equal(db3.rows[0].sms_status, 'queued');
});


test('견적 신청: 고른 조건(선택)이 저장되고 문자에 들어감', async () => {
  const { validate, buildSmsText } = await import('../netlify/lib/lead.mjs');
  const v = validate({ name: '홍길동', phone: '010-1234-5678', agree: true, car_name: '기아 모닝', detail: { term: '60개월', deposit: '선수금 10%', mileage: '연 1만km' } });
  assert.deepEqual(v.lead.detail, { term: '60개월', deposit: '선수금 10%', mileage: '연 1만km' });
  const short = buildSmsText(v.lead, 'short');
  assert.match(short, /60개월 선10% 1만km/); assert.ok([...short].reduce((n, c) => n + (c.charCodeAt(0) > 127 ? 2 : 1), 0) <= 90);
  assert.match(buildSmsText(v.lead, 'long'), /조건: 60개월 · 선수금 10% · 연 1만km/);
  const none = validate({ name: '홍길동', phone: '010-1234-5678', agree: true, detail: { term: '', deposit: '', mileage: '' } });
  assert.deepEqual(none.lead.detail, {}); assert.doesNotMatch(buildSmsText(none.lead, 'long'), /조건/);
});
