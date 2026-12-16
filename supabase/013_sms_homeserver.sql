-- 13단계 변경: 상담 문자를 홈서버에서 보내기
-- 이유: 솔라피가 문자 발송 키에 고정 IP 등록을 필수로 바꿈 → IP가 계속 바뀌는 Netlify 대신
--       주소가 하나인 홈서버가 "보낼 문자 목록(sms_outbox)"을 가져가서 보냄
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
-- 실행 후 맨 아래 select 결과(홈서버 토큰)를 홈서버 .env의 SMS_WORKER_TOKEN에 넣으세요. 채팅에 붙여넣지 마세요.
create extension if not exists pgcrypto;

-- 1) 상담마다 문자 내용 보관 (다시 보내기용)
alter table public.leads add column if not exists sms_body text;

-- 2) 보낼 문자 목록
create table if not exists public.sms_outbox (
  id bigserial primary key,
  lead_id uuid references public.leads(id) on delete set null,
  kind text not null default 'lead' check (kind in ('lead', 'alert', 'resend')),
  recipients text[] not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'expired')),
  tries integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index if not exists sms_outbox_queued on public.sms_outbox (id) where status in ('queued', 'sending');
alter table public.sms_outbox enable row level security;  -- 규칙 없음 = 고객·관리자 브라우저는 직접 못 봄
revoke all on public.sms_outbox from anon, authenticated;

-- 3) 홈서버 토큰 (아무도 직접 못 읽는 표)
create table if not exists public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (name, value) values ('sms_worker', encode(gen_random_bytes(24), 'hex')) on conflict (name) do nothing;

-- 4) 홈서버가 마지막으로 확인한 시각 (관리자 문자 설정에 표시)
alter table public.settings add column if not exists sms_worker_seen timestamptz;
alter table public.settings add column if not exists sms_worker_ip text;

create or replace function public.sms_token_ok(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_secrets where name = 'sms_worker' and value = p_token and length(coalesce(p_token, '')) >= 32);
$$;
revoke all on function public.sms_token_ok(text) from public, anon, authenticated;

-- 5) 홈서버: 보낼 문자 가져가기
create or replace function public.sms_claim(p_token text, p_limit integer default 10, p_ip text default null)
returns table (id bigint, kind text, recipients text[], body text, created_at timestamptz, tries integer)
language plpgsql security definer set search_path = public as $$
begin
  if not public.sms_token_ok(p_token) then raise exception 'bad token'; end if;
  update public.settings set sms_worker_seen = now(), sms_worker_ip = coalesce(left(p_ip, 45), sms_worker_ip) where settings.id = 1;
  -- 24시간 지난 건은 보내지 않음 (관리자 상담 목록에서 확인)
  with old as (
    update public.sms_outbox o set status = 'expired', error = concat_ws(' / ', o.error, '24시간 지나 자동 발송 안 함')
    where o.status in ('queued', 'sending') and o.created_at < now() - interval '24 hours' returning o.lead_id)
  update public.leads l set sms_status = 'expired' from old where l.id = old.lead_id;
  -- 보내다 멈춘 건(홈서버 재시작 등)은 2분 뒤 다시 대기로
  update public.sms_outbox o set status = 'queued' where o.status = 'sending' and o.claimed_at < now() - interval '2 minutes';
  return query
    update public.sms_outbox o set status = 'sending', claimed_at = now(), tries = o.tries + 1
    where o.id in (select q.id from public.sms_outbox q where q.status = 'queued' order by q.id limit greatest(1, least(p_limit, 50)) for update skip locked)
    returning o.id, o.kind, o.recipients, o.body, o.created_at, o.tries;
end $$;

-- 6) 홈서버: 결과 알리기 (p_final=false면 다시 대기 → 다음에 재시도)
create or replace function public.sms_report(p_token text, p_id bigint, p_ok boolean, p_error text default null, p_final boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare lid uuid; st text;
begin
  if not public.sms_token_ok(p_token) then raise exception 'bad token'; end if;
  st := case when p_ok then 'sent' when p_final then 'failed' else 'queued' end;
  update public.sms_outbox set status = st, error = left(p_error, 300), sent_at = case when p_ok then now() end
  where id = p_id returning lead_id into lid;
  if lid is not null then
    update public.leads set sms_status = case st when 'queued' then 'queued' else st end, sms_error = left(p_error, 300) where id = lid;
  end if;
end $$;

grant execute on function public.sms_claim(text, integer, text) to anon, authenticated;
grant execute on function public.sms_report(text, bigint, boolean, text, boolean) to anon, authenticated;

-- 7) 관리자: 다시 보내기 (상담 권한 필요) — 지금 문자 설정의 받는 번호로 보냄
create or replace function public.sms_resend(p_lead uuid)
returns void language plpgsql security definer set search_path = public as $$
declare b text; r text[];
begin
  if not public.has_perm('leads') then raise exception '상담 목록 권한이 없어요'; end if;
  select sms_body into b from public.leads where id = p_lead;
  if b is null or b = '' then raise exception '이 상담은 문자 내용이 없어요 (예전 신청)'; end if;
  select coalesce(sms_recipients, '{}') into r from public.settings where id = 1;
  if array_length(r, 1) is null then raise exception '문자 설정에 받는 번호가 없어요'; end if;
  if exists (select 1 from public.sms_outbox where lead_id = p_lead and status in ('queued', 'sending')) then raise exception '이미 보내는 중이에요'; end if;
  insert into public.sms_outbox (lead_id, kind, recipients, body) values (p_lead, 'resend', r, '[다시보냄] ' || b);
  update public.leads set sms_status = 'queued', sms_error = null where id = p_lead;
end $$;
revoke all on function public.sms_resend(uuid) from public, anon;
grant execute on function public.sms_resend(uuid) to authenticated;

-- 8) 홈서버 확인 시각은 서버 기록이라 관리자 화면에서 못 바꾸게
create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap, new.alert_enabled, new.alert_recipients)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap, old.alert_enabled, old.alert_recipients)
     and not public.has_perm('sms') then raise exception '문자 설정 권한이 없어요'; end if;
  if (new.theme, new.show_stats, new.stat_quotes, new.stat_month, new.stat_total, new.video_main_id, new.video_main_title,
      new.video_shorts_id, new.video_shorts_title, new.video_main_list,
      new.side_mode, new.side_tag, new.side_title, new.side_desc, new.side_points, new.side_btn, new.tv_title)
     is distinct from (old.theme, old.show_stats, old.stat_quotes, old.stat_month, old.stat_total, old.video_main_id, old.video_main_title,
      old.video_shorts_id, old.video_shorts_title, old.video_main_list,
      old.side_mode, old.side_tag, old.side_title, old.side_desc, old.side_points, old.side_btn, old.tv_title)
     and not public.has_perm('design') then raise exception '사이트 디자인 권한이 없어요'; end if;
  if (new.brand, new.brand_partner, new.dealer_badge, new.phone, new.company_name, new.ceo, new.biz_no, new.address, new.hours,
      new.privacy_name, new.privacy_phone, new.privacy_email)
     is distinct from (old.brand, old.brand_partner, old.dealer_badge, old.phone, old.company_name, old.ceo, old.biz_no, old.address, old.hours,
      old.privacy_name, old.privacy_phone, old.privacy_email)
     and not public.has_perm('info') then raise exception '사이트 정보 권한이 없어요'; end if;
  if new.alert_sent is distinct from old.alert_sent then new.alert_sent := old.alert_sent; end if; -- 기록은 서버만
  new.sms_worker_seen := old.sms_worker_seen; new.sms_worker_ip := old.sms_worker_ip;              -- 홈서버 기록
  return new;
end $$;

-- 홈서버 토큰 확인 (이 값을 홈서버 .env SMS_WORKER_TOKEN= 뒤에 붙여넣기)
select value as "SMS_WORKER_TOKEN" from public.app_secrets where name = 'sms_worker';
