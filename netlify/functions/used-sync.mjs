// POST /api/used-sync — 홈서버 엔카 수집기가 중고렌트 매물을 보내는 곳 (X-Sync-Token 필요)
import { handleUsedSync } from '../lib/used.mjs';
import { supabaseDb, supabaseStorage } from '../lib/services.mjs';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export default async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false, error: 'POST only' });
  const env = (k) => (typeof Netlify !== 'undefined' ? Netlify.env.get(k) : process.env[k]) || '';
  if (!env('USED_SYNC_TOKEN') || !env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) return json(503, { ok: false, error: 'not configured' });
  const raw = await req.text();
  if (raw.length > 5_500_000) return json(413, { ok: false, error: 'too large' });
  let body; try { body = JSON.parse(raw); } catch { return json(400, { ok: false, error: 'json' }); }
  try {
    const out = await handleUsedSync(body, req.headers.get('x-sync-token') || '', {
      token: env('USED_SYNC_TOKEN'), now: () => Date.now(),
      db: supabaseDb(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY')),
      storage: supabaseStorage(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
    });
    return json(out.status, out.body);
  } catch (e) {
    console.error('used-sync error', e);
    return json(500, { ok: false, error: String(e.message || e).slice(0, 200) });
  }
};
