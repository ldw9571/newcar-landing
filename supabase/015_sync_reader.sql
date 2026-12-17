-- 15단계: 홈서버용 "읽기 전용" 계정 (운영 → 개발 복사, 운영 백업)
-- ⚠️ 운영(newcar-landing) 프로젝트에서만 실행. 개발(newcar-dev)에는 실행하지 않아도 됨
-- 이 계정은 표를 읽기만 할 수 있음 (추가·수정·삭제 권한 없음). 여러 번 실행해도 안전
-- 맨 아래 결과의 비밀번호는 홈서버 설정에만 넣고 채팅에 붙여넣지 마세요
create extension if not exists pgcrypto;
create table if not exists public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (name, value) values ('sync_reader_pw', encode(gen_random_bytes(18), 'hex')) on conflict (name) do nothing;

do $$
declare pw text := (select value from public.app_secrets where name = 'sync_reader_pw');
begin
  if not exists (select 1 from pg_roles where rolname = 'sync_reader') then
    execute format('create role sync_reader login password %L', pw);
  else
    execute format('alter role sync_reader login password %L', pw);
  end if;
end $$;

grant usage on schema public to sync_reader;
grant select on public.cars, public.used_cars, public.used_car_sellers, public.settings, public.leads, public.admins, public.sms_outbox to sync_reader;

-- 표마다 RLS(행 보안)가 켜져 있어서, 읽기 전용 계정이 읽을 수 있게 "읽기만" 규칙 추가
do $$
declare t text;
begin
  foreach t in array array['cars', 'used_cars', 'used_car_sellers', 'settings', 'leads', 'admins', 'sms_outbox'] loop
    execute format('drop policy if exists "sync_reader: read" on public.%I', t);
    execute format('create policy "sync_reader: read" on public.%I for select to sync_reader using (true)', t);
  end loop;
end $$;

-- 홈서버 .env 에 넣을 비밀번호 (SYNC_PROD_DB_URL 안에 들어감)
select value as "sync_reader 비밀번호" from public.app_secrets where name = 'sync_reader_pw';
