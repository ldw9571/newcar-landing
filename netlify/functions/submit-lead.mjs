// POST /api/lead — 상담 신청 받기 + 문자 알림
import { handleLead } from '../lib/lead.mjs';
import { supabaseDb, supabaseStorage, solapiSender } from '../lib/services.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export default async (req, context) => {
  if (req.method !== 'POST') return json(405, { ok: false, message: 'POST only' });
  const env = (k) => (typeof Netlify !== 'undefined' ? Netlify.env.get(k) : process.env[k]) || '';
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) {
    console.error('SUPABASE 환경변수가 비어 있음');
    return json(500, { ok: false, message: '접수 설정이 아직 완료되지 않았습니다. 전화로 문의해 주세요.' });
  }
  const raw = await req.text();
  if (raw.length > 5_500_000) return json(413, { ok: false, message: '사진 용량이 너무 큽니다. 사진 수를 줄여 주세요.' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { ok: false, message: '잘못된 요청입니다.' }); }

  try {
    const out = await handleLead(body, context?.ip || req.headers.get('x-nf-client-connection-ip') || '', {
      now: () => Date.now(),
      salt: env('IP_HASH_SALT') || 'change-me',
      db: supabaseDb(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')),
      storage: supabaseStorage(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')),
      sendSms: solapiSender({ apiKey: env('SOLAPI_API_KEY'), apiSecret: env('SOLAPI_API_SECRET'), from: env('SOLAPI_SENDER') })
    });
    return json(out.status, out.body);
  } catch (e) {
    console.error('lead error', e);
    return json(500, { ok: false, message: '접수 중 문제가 생겼습니다. 잠시 후 다시 시도하시거나 전화로 문의해 주세요.' });
  }
};
