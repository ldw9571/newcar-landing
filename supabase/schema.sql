-- 신차렌트 홈페이지 DB 구조 (Supabase SQL Editor에 통째로 붙여넣고 Run)
-- 여러 번 실행해도 안전하게 작성됨

-- 1) 관리자 목록 ------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'dev' check (role in ('dev', 'sales')), -- dev: 개발자(전체), sales: 판매관리자(차량·상담)
  email text,
  memo text,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_dev()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'dev');
$$;

-- 2) 차량 ------------------------------------------------------------------
create table if not exists public.cars (
  id uuid primary key default gen_random_uuid(),
  brand text not null default '',
  name text not null,
  trim text not null default '',
  category text not null default '국산' check (category in ('국산', '수입', '전기')),
  monthly_price integer not null check (monthly_price >= 0),
  term_text text not null default '60개월',
  deposit_text text not null default '선수금 10%',
  mileage_text text not null default '연 2만km',
  badge text not null default '특판',
  body_type text not null default 'suv' check (body_type in ('suv', 'sedan')),
  image_url text,
  featured boolean not null default false,
  visible boolean not null default true,
  sort integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) 상담 신청 --------------------------------------------------------------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  phone text not null,
  customer_type text not null default '개인',
  car_id uuid references public.cars(id) on delete set null,
  car_name text not null default '상담 후 결정',
  memo text not null default '',
  ip_hash text not null default '',
  -- sent | skipped_dup | skipped_cap | blocked_ip | disabled | failed
  sms_status text not null default 'failed',
  sms_error text,
  -- 2차: new | consulting | contracted | delivered | canceled
  status text not null default 'new',
  assignee text,
  note text
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_phone_idx on public.leads (phone, created_at desc);
create index if not exists leads_ip_idx on public.leads (ip_hash, created_at desc);

-- 4) 사이트 설정 (한 줄만 사용) ------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1 check (id = 1),
  theme text not null default 'blue' check (theme in ('blue', 'ice', 'charcoal', 'mono', 'midnight', 'red', 'skw', 'skg')),
  sms_enabled boolean not null default true,
  sms_recipients text[] not null default '{}',
  sms_format text not null default 'short' check (sms_format in ('short', 'long')),
  dedupe_hours integer not null default 24 check (dedupe_hours between 0 and 720),
  ip_per_hour integer not null default 3 check (ip_per_hour between 1 and 100),
  daily_cap integer not null default 30 check (daily_cap between 0 and 1000),
  show_stats boolean not null default false,
  stat_quotes integer not null default 0 check (stat_quotes >= 0),
  stat_month integer not null default 0 check (stat_month >= 0),
  stat_total integer not null default 0 check (stat_total >= 0),
  video_main_id text not null default 'WipGGQcNIBs' check (video_main_id ~ '^([A-Za-z0-9_-]{11})?$'),
  video_main_title text not null default '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!',
  video_shorts_id text not null default 't0Nz3regnoE' check (video_shorts_id ~ '^([A-Za-z0-9_-]{11})?$'),
  video_shorts_title text not null default '차찾남 쇼츠',
  brand text not null default '중앙센터',
  brand_partner text not null default 'SK렌터카',
  dealer_badge text not null default 'SK렌터카 정식 대리점',
  phone text not null default '0000-0000',
  company_name text not null default '',
  ceo text not null default '',
  biz_no text not null default '',
  address text not null default '',
  hours text not null default '평일 09:00~18:00',
  video_main_list jsonb not null default '[{"id":"WipGGQcNIBs","title":"[LIVE] 차찾남의 봄맞이 중고차 핫 딜!"}]'::jsonb check (jsonb_typeof(video_main_list) = 'array' and jsonb_array_length(video_main_list) <= 5),
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- 고객 화면이 읽는 공개 정보(테마·실적 숫자). 문자 받는 번호 등은 노출하지 않음
create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;

-- 5) 보안 규칙(RLS) ---------------------------------------------------------
alter table public.admins enable row level security;
alter table public.cars enable row level security;
alter table public.leads enable row level security;
alter table public.settings enable row level security;

drop policy if exists "admins: self read" on public.admins;
create policy "admins: self read" on public.admins for select to authenticated using (user_id = auth.uid());

drop policy if exists "cars: public read visible" on public.cars;
create policy "cars: public read visible" on public.cars for select to anon, authenticated using (visible or public.is_admin());
drop policy if exists "cars: admin write" on public.cars;
create policy "cars: admin write" on public.cars for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 상담 신청은 서버 함수(service role)만 넣음. 고객 브라우저는 직접 못 넣고 못 읽음
drop policy if exists "leads: admin read" on public.leads;
create policy "leads: admin read" on public.leads for select to authenticated using (public.is_admin());
drop policy if exists "leads: admin update" on public.leads;
create policy "leads: admin update" on public.leads for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "leads: admin delete" on public.leads;
drop policy if exists "leads: dev delete" on public.leads;
create policy "leads: dev delete" on public.leads for delete to authenticated using (public.is_dev());

drop policy if exists "settings: admin read" on public.settings;
create policy "settings: admin read" on public.settings for select to authenticated using (public.is_admin());
drop policy if exists "settings: admin update" on public.settings;
drop policy if exists "settings: dev update" on public.settings;
create policy "settings: dev update" on public.settings for update to authenticated using (public.is_dev()) with check (public.is_dev());

-- 6) 차량 사진 저장소 ---------------------------------------------------------
insert into storage.buckets (id, name, public) values ('car-images', 'car-images', true)
on conflict (id) do nothing;

drop policy if exists "car-images: admin upload" on storage.objects;
create policy "car-images: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'car-images' and public.is_admin());
drop policy if exists "car-images: admin update" on storage.objects;
create policy "car-images: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'car-images' and public.is_admin());
drop policy if exists "car-images: admin delete" on storage.objects;
create policy "car-images: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'car-images' and public.is_admin());

-- 6) 관리자 등급 관리 (개발자만) ---------------------------------------------
drop policy if exists "admins: dev read all" on public.admins;
create policy "admins: dev read all" on public.admins for select to authenticated using (public.is_dev());

-- 개발자만: 판매관리자 지정 (계정은 Supabase > Authentication > Users 에서 먼저 만들기)
create or replace function public.admin_assign(p_email text, p_role text, p_memo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_dev() then raise exception '개발자만 지정할 수 있어요'; end if;
  if p_role not in ('dev', 'sales') then raise exception '등급이 올바르지 않아요'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception '그 이메일의 계정이 없어요. Supabase > Authentication > Users에서 먼저 만들어 주세요'; end if;
  if uid = auth.uid() and p_role <> 'dev' then raise exception '내 계정의 등급은 바꿀 수 없어요'; end if;
  insert into public.admins (user_id, role, email, memo) values (uid, p_role, lower(trim(p_email)), p_memo)
  on conflict (user_id) do update set role = excluded.role, email = excluded.email, memo = coalesce(excluded.memo, public.admins.memo);
end $$;

create or replace function public.admin_remove(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dev() then raise exception '개발자만 해제할 수 있어요'; end if;
  if p_user = auth.uid() then raise exception '내 계정은 해제할 수 없어요'; end if;
  delete from public.admins where user_id = p_user;
end $$;

revoke all on function public.admin_assign(text, text, text) from public, anon;
revoke all on function public.admin_remove(uuid) from public, anon;
grant execute on function public.admin_assign(text, text, text) to authenticated;
grant execute on function public.admin_remove(uuid) to authenticated;


-- 7) 예시 차량 (원하면 실행 후 관리자 화면에서 수정·삭제) ----------------------------
insert into public.cars (brand, name, trim, category, monthly_price, deposit_text, badge, body_type, featured, sort)
select * from (values
  ('KIA', '쏘렌토 하이브리드', '1.6T 노블레스', '국산', 450000, '선수금 10%', '즉시출고', 'suv', true, 10),
  ('TESLA', '모델Y', 'RWD · 전기 · 5인승', '전기', 500000, '선수금 10%', '특판', 'suv', false, 20),
  ('BMW', '520i M 스포츠', '가솔린 · 2.0', '수입', 790000, '선수금 20%', '특판', 'sedan', false, 30)
) as v(brand, name, trim, category, monthly_price, deposit_text, badge, body_type, featured, sort)
where not exists (select 1 from public.cars);

-- 8) 관리자 등록 방법 --------------------------------------------------------
-- Authentication > Users 에서 관리자 계정(이메일/비밀번호)을 만든 뒤 아래 실행:
-- 첫 관리자(개발자)는 SQL로 한 번만:
-- insert into public.admins (user_id, role, email, memo)
--   select id, 'dev', email, '개발자' from auth.users where email = '개발자이메일@example.com';
-- 판매관리자는 계정을 만든 뒤 관리자 화면 > 관리자 계정 에서 이메일로 지정합니다.

-- 9) 메뉴별 권한 (개발자가 판매관리자에게 골라서 줌) ----------------------------
alter table public.admins add column if not exists perms text[] not null default '{cars,leads}';
alter table public.admins drop constraint if exists admins_perms_check;
alter table public.admins add constraint admins_perms_check check (perms <@ array['cars','leads','sms','design','info']::text[]);

create or replace function public.has_perm(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and (role = 'dev' or p = any(perms)));
$$;

-- 차량 + 차량 사진
drop policy if exists "cars: admin write" on public.cars;
drop policy if exists "cars: perm write" on public.cars;
create policy "cars: perm write" on public.cars for all to authenticated using (public.has_perm('cars')) with check (public.has_perm('cars'));
drop policy if exists "car-images: admin upload" on storage.objects;
create policy "car-images: admin upload" on storage.objects for insert to authenticated with check (bucket_id = 'car-images' and public.has_perm('cars'));
drop policy if exists "car-images: admin update" on storage.objects;
create policy "car-images: admin update" on storage.objects for update to authenticated using (bucket_id = 'car-images' and public.has_perm('cars'));
drop policy if exists "car-images: admin delete" on storage.objects;
create policy "car-images: admin delete" on storage.objects for delete to authenticated using (bucket_id = 'car-images' and public.has_perm('cars'));

-- 상담
drop policy if exists "leads: admin read" on public.leads;
drop policy if exists "leads: perm read" on public.leads;
create policy "leads: perm read" on public.leads for select to authenticated using (public.has_perm('leads') or public.has_perm('sms'));
drop policy if exists "leads: admin update" on public.leads;
drop policy if exists "leads: perm update" on public.leads;
create policy "leads: perm update" on public.leads for update to authenticated using (public.has_perm('leads')) with check (public.has_perm('leads'));

-- 설정: 권한 있는 항목만 바꿀 수 있게 (문자 / 디자인·영상·실적 / 사이트 정보)
drop policy if exists "settings: dev update" on public.settings;
drop policy if exists "settings: perm update" on public.settings;
create policy "settings: perm update" on public.settings for update to authenticated
  using (public.has_perm('sms') or public.has_perm('design') or public.has_perm('info'))
  with check (public.has_perm('sms') or public.has_perm('design') or public.has_perm('info'));

create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- 서버(문자 발송 함수) 쪽 변경은 통과
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap)
     and not public.has_perm('sms') then raise exception '문자 설정 권한이 없어요'; end if;
  if (new.theme, new.show_stats, new.stat_quotes, new.stat_month, new.stat_total, new.video_main_id, new.video_main_title,
      new.video_shorts_id, new.video_shorts_title, new.video_main_list)
     is distinct from (old.theme, old.show_stats, old.stat_quotes, old.stat_month, old.stat_total, old.video_main_id, old.video_main_title,
      old.video_shorts_id, old.video_shorts_title, old.video_main_list)
     and not public.has_perm('design') then raise exception '사이트 디자인 권한이 없어요'; end if;
  if (new.brand, new.brand_partner, new.dealer_badge, new.phone, new.company_name, new.ceo, new.biz_no, new.address, new.hours)
     is distinct from (old.brand, old.brand_partner, old.dealer_badge, old.phone, old.company_name, old.ceo, old.biz_no, old.address, old.hours)
     and not public.has_perm('info') then raise exception '사이트 정보 권한이 없어요'; end if;
  return new;
end $$;
drop trigger if exists settings_guard on public.settings;
create trigger settings_guard before update on public.settings for each row execute function public.settings_guard();

-- 개발자만: 관리자 지정(권한 포함) / 권한 바꾸기
drop function if exists public.admin_assign(text, text, text);
create or replace function public.admin_assign(p_email text, p_role text, p_memo text default null, p_perms text[] default '{cars,leads}')
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not public.is_dev() then raise exception '개발자만 지정할 수 있어요'; end if;
  if p_role not in ('dev', 'sales') then raise exception '등급이 올바르지 않아요'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception '그 이메일의 계정이 없어요. Supabase > Authentication > Users에서 먼저 만들어 주세요'; end if;
  if uid = auth.uid() and p_role <> 'dev' then raise exception '내 계정의 등급은 바꿀 수 없어요'; end if;
  insert into public.admins (user_id, role, email, memo, perms) values (uid, p_role, lower(trim(p_email)), p_memo, coalesce(p_perms, '{}'))
  on conflict (user_id) do update set role = excluded.role, email = excluded.email, perms = excluded.perms,
    memo = coalesce(excluded.memo, public.admins.memo);
end $$;

create or replace function public.admin_set_perms(p_user uuid, p_perms text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dev() then raise exception '개발자만 권한을 바꿀 수 있어요'; end if;
  update public.admins set perms = coalesce(p_perms, '{}') where user_id = p_user;
end $$;

revoke all on function public.admin_assign(text, text, text, text[]) from public, anon;
revoke all on function public.admin_set_perms(uuid, text[]) from public, anon;
grant execute on function public.admin_assign(text, text, text, text[]) to authenticated;
grant execute on function public.admin_set_perms(uuid, text[]) to authenticated;

-- 10) 악용 방지 알림 ---------------------------------------------------------
alter table public.settings add column if not exists alert_enabled boolean not null default true;
alter table public.settings add column if not exists alert_recipients text[] not null default '{}';
alter table public.settings add column if not exists alert_sent jsonb not null default '{}'::jsonb;

-- 서버(문자 발송 함수)만 호출: 오늘 이 종류 알림을 아직 안 보냈으면 기록하고 true
create or replace function public.claim_alert(p_type text, p_day text)
returns boolean language plpgsql security definer set search_path = public as $$
declare done boolean;
begin
  update public.settings set alert_sent = alert_sent || jsonb_build_object(p_type, p_day)
   where id = 1 and coalesce(alert_sent ->> p_type, '') <> p_day
  returning true into done;
  return coalesce(done, false);
end $$;
revoke all on function public.claim_alert(text, text) from public, anon, authenticated;
grant execute on function public.claim_alert(text, text) to service_role;

-- 알림 설정은 "문자 설정" 권한에 포함
create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap, new.alert_enabled, new.alert_recipients)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap, old.alert_enabled, old.alert_recipients)
     and not public.has_perm('sms') then raise exception '문자 설정 권한이 없어요'; end if;
  if (new.theme, new.show_stats, new.stat_quotes, new.stat_month, new.stat_total, new.video_main_id, new.video_main_title,
      new.video_shorts_id, new.video_shorts_title, new.video_main_list)
     is distinct from (old.theme, old.show_stats, old.stat_quotes, old.stat_month, old.stat_total, old.video_main_id, old.video_main_title,
      old.video_shorts_id, old.video_shorts_title, old.video_main_list)
     and not public.has_perm('design') then raise exception '사이트 디자인 권한이 없어요'; end if;
  if (new.brand, new.brand_partner, new.dealer_badge, new.phone, new.company_name, new.ceo, new.biz_no, new.address, new.hours)
     is distinct from (old.brand, old.brand_partner, old.dealer_badge, old.phone, old.company_name, old.ceo, old.biz_no, old.address, old.hours)
     and not public.has_perm('info') then raise exception '사이트 정보 권한이 없어요'; end if;
  if new.alert_sent is distinct from old.alert_sent then new.alert_sent := old.alert_sent; end if; -- 기록은 서버만
  return new;
end $$;

-- 11) 여러 페이지: 즉시출고·조건표·견적검증·중고렌트 ------------------------------
-- 1) 신차: 즉시출고 + 셀프견적 조건표 -------------------------------------------
alter table public.cars add column if not exists instant boolean not null default false;   -- 즉시출고
alter table public.cars add column if not exists stock integer not null default 0 check (stock >= 0); -- 즉시출고 대수 (0 = 표시 안 함)
-- 조건표: [{"term":"60개월","deposit":"선수금 10%","mileage":"연 2만km","monthly":450000}, ...]
alter table public.cars add column if not exists price_table jsonb not null default '[]'::jsonb;
alter table public.cars drop constraint if exists cars_price_table_check;
alter table public.cars add constraint cars_price_table_check check (jsonb_typeof(price_table) = 'array' and jsonb_array_length(price_table) <= 60);

-- 2) 신청 종류: 견적요청 / 셀프견적 / 견적검증 / 중고렌트 -------------------------------
alter table public.leads add column if not exists kind text not null default 'quote';
alter table public.leads drop constraint if exists leads_kind_check;
alter table public.leads add constraint leads_kind_check check (kind in ('quote', 'self', 'verify', 'used'));
alter table public.leads add column if not exists detail jsonb not null default '{}'::jsonb;      -- 셀프견적 조건 등
alter table public.leads add column if not exists attachments text[] not null default '{}';      -- 견적서 사진 경로(비공개)
alter table public.leads add column if not exists used_car_id uuid;

-- 견적서 사진: 비공개 보관함. 올리기는 서버만, 보기는 상담 권한 있는 관리자만
insert into storage.buckets (id, name, public) values ('quote-docs', 'quote-docs', false) on conflict (id) do update set public = false;
drop policy if exists "quote-docs: admin read" on storage.objects;
create policy "quote-docs: admin read" on storage.objects for select to authenticated
  using (bucket_id = 'quote-docs' and public.has_perm('leads'));

-- 3) 중고렌트 (엔카 수집기가 자동 등록) ------------------------------------------------
create table if not exists public.used_cars (
  id uuid primary key default gen_random_uuid(),
  encar_id text unique,                 -- 엔카 차량번호 (직접 등록하면 비어 있음)
  title text not null default '',
  manufacturer text not null default '',
  model text not null default '',
  grade text not null default '',
  year_month text not null default '',  -- 202403
  mileage integer,                      -- km
  fuel text not null default '',
  color text not null default '',
  monthly_fee integer,                  -- 만원
  residual_month integer,               -- 잔여 개월
  deposit_price integer,                -- 보증금(만원)
  advance_price integer,                -- 선납금(만원)
  one_line text not null default '',
  contents text not null default '',    -- 판매자 소개글
  photos text[] not null default '{}',  -- 공개 사진 주소
  encar_url text not null default '',
  status text not null default 'sale' check (status in ('sale', 'sold')),
  sold_at timestamptz,
  visible boolean not null default true,
  sort integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists used_cars_list_idx on public.used_cars (status, visible, sort, created_at desc);
alter table public.used_cars enable row level security;

-- 권한에 '중고렌트(used)' 추가
alter table public.admins drop constraint if exists admins_perms_check;
alter table public.admins add constraint admins_perms_check check (perms <@ array['cars','used','leads','sms','design','info']::text[]);

drop policy if exists "used: public read" on public.used_cars;
create policy "used: public read" on public.used_cars for select to anon, authenticated using (visible or public.has_perm('used'));
drop policy if exists "used: perm write" on public.used_cars;
create policy "used: perm write" on public.used_cars for all to authenticated using (public.has_perm('used')) with check (public.has_perm('used'));

-- 중고 사진: 공개 보관함. 올리기는 서버(수집기 연동)와 중고렌트 권한 관리자
insert into storage.buckets (id, name, public) values ('used-photos', 'used-photos', true) on conflict (id) do nothing;
drop policy if exists "used-photos: perm write" on storage.objects;
create policy "used-photos: perm write" on storage.objects for insert to authenticated with check (bucket_id = 'used-photos' and public.has_perm('used'));
drop policy if exists "used-photos: perm delete" on storage.objects;
create policy "used-photos: perm delete" on storage.objects for delete to authenticated using (bucket_id = 'used-photos' and public.has_perm('used'));

-- 12) 목록용 작은 사진 + 저장 용량 확인 -------------------------------------------
alter table public.used_cars add column if not exists thumb text not null default '';  -- 목록용 작은 사진

-- 서버(수집기 연동)만 호출: 보관함별 사용량과 DB 크기(바이트)
create or replace function public.storage_usage()
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'buckets', coalesce((select jsonb_object_agg(bucket_id, bytes) from (
        select bucket_id, sum(coalesce((metadata->>'size')::bigint, 0)) as bytes from storage.objects group by bucket_id) b), '{}'::jsonb),
    'db_bytes', pg_database_size(current_database())
  );
$$;
revoke all on function public.storage_usage() from public, anon, authenticated;
grant execute on function public.storage_usage() to service_role;

-- 12) 메인 오른쪽 카드 문구 · 영상 구역 제목 · 개인정보 보호책임자 ------------------
alter table public.settings add column if not exists side_mode text not null default 'dealer';
alter table public.settings drop constraint if exists settings_side_mode_check;
alter table public.settings add constraint settings_side_mode_check check (side_mode in ('dealer', 'video'));
alter table public.settings add column if not exists side_tag text not null default 'SK렌터카 정식 대리점';
alter table public.settings add column if not exists side_title text not null default E'SK렌터카\n정식 대리점\n중앙센터';
alter table public.settings add column if not exists side_desc text not null default 'SK렌터카와 정식 계약한 대리점이 견적부터 출고까지 직접 상담합니다.';
alter table public.settings add column if not exists side_points text not null default E'SK렌터카 정식 계약 대리점\n이번 달 특판 조건 바로 안내\n계약부터 출고까지 1:1 전담';
alter table public.settings add column if not exists side_btn text not null default '무료 견적 받기';
alter table public.settings add column if not exists tv_title text not null default '상담 영상';
alter table public.settings add column if not exists privacy_name text not null default '';
alter table public.settings add column if not exists privacy_phone text not null default '';
alter table public.settings add column if not exists privacy_email text not null default '';

create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours,
         side_mode, side_tag, side_title, side_desc, side_points, side_btn, tv_title,
         privacy_name, privacy_phone, privacy_email
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;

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
  return new;
end $$;

-- 13) 상담 문자 홈서버 발송 (sms_outbox · 홈서버 토큰 · 다시 보내기) ----------------------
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

-- 14) 중고렌트 판매자 계정 (관리자만) --------------------------------------------
create table if not exists public.used_car_sellers (
  encar_id text primary key,
  seller_id text not null default '',
  seller_name text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.used_car_sellers enable row level security;
revoke all on public.used_car_sellers from anon;
grant select on public.used_car_sellers to authenticated;
drop policy if exists "used sellers: perm read" on public.used_car_sellers;
create policy "used sellers: perm read" on public.used_car_sellers for select to authenticated using (public.has_perm('used'));

-- 16) 문자 잔액 미리 알림 ---------------------------------------------------------
alter table public.settings add column if not exists sms_balance integer;            -- 솔라피 잔액(원, 포인트 포함)
alter table public.settings add column if not exists sms_balance_at timestamptz;     -- 마지막 확인 시각
alter table public.settings add column if not exists sms_low_balance integer not null default 3000;  -- 이 금액 아래면 알림

-- 홈서버: 잔액 알리기 (낮으면 오늘 처음일 때만 알림 문자를 보낼 문자 목록에 넣음)
create or replace function public.sms_balance_report(p_token text, p_balance integer)
returns text language plpgsql security definer set search_path = public as $$
declare s public.settings; day text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD'); r text[];
begin
  if not public.sms_token_ok(p_token) then raise exception 'bad token'; end if;
  update public.settings set sms_balance = p_balance, sms_balance_at = now() where id = 1 returning * into s;
  if p_balance is null or p_balance >= s.sms_low_balance then return 'ok'; end if;
  if coalesce(s.alert_sent ->> 'low_balance', '') = day then return 'already'; end if;
  select array(select distinct x from unnest(coalesce(s.sms_recipients, '{}') || coalesce(s.alert_recipients, '{}')) x where x <> '') into r;
  if array_length(r, 1) is null then return 'no_recipient'; end if;
  update public.settings set alert_sent = alert_sent || jsonb_build_object('low_balance', day) where id = 1;
  insert into public.sms_outbox (kind, recipients, body)
  values ('alert', r, '[홈페이지] 상담 문자 잔액 ' || to_char(p_balance, 'FM999,999,990') || '원 남음. 솔라피에서 충전해 주세요 (약 ' || (p_balance / 20) || '건)');
  return 'alerted';
end $$;
grant execute on function public.sms_balance_report(text, integer) to anon, authenticated;

create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap, new.alert_enabled, new.alert_recipients, new.sms_low_balance)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap, old.alert_enabled, old.alert_recipients, old.sms_low_balance)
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
  new.sms_balance := old.sms_balance; new.sms_balance_at := old.sms_balance_at;
  return new;
end $$;

-- 17) 분석: 상담 상태·방문 수·광고비 ------------------------------------------------

-- ① 상담 진행 상태 -------------------------------------------------------------
-- status: new(신규) | consulting(상담중) | contracted(계약) | delivered(출고) | canceled(취소)
alter table public.leads add column if not exists status_at timestamptz;      -- 상태를 마지막으로 바꾼 때
alter table public.leads add column if not exists contracted_at timestamptz;  -- 계약으로 바꾼 때 (출고도 계약으로 셈)
alter table public.leads add column if not exists source text not null default '';   -- 유입: naver_ad | naver | google | daum | kakao | instagram | youtube | direct | other
alter table public.leads add column if not exists keyword text not null default '';  -- 광고 키워드 / 검색어 (있을 때만)
alter table public.leads add column if not exists landing text not null default '';  -- 처음 들어온 페이지
update public.leads set status = 'new' where status is null or status not in ('new', 'consulting', 'contracted', 'delivered', 'canceled');
alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check check (status in ('new', 'consulting', 'contracted', 'delivered', 'canceled'));
create index if not exists leads_status_idx on public.leads (status, created_at desc);

create or replace function public.leads_status_stamp()
returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.status_at := now();
    if new.status in ('contracted', 'delivered') and new.contracted_at is null then new.contracted_at := now(); end if;
    if new.status in ('new', 'consulting', 'canceled') then new.contracted_at := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_status_stamp on public.leads;
create trigger leads_status_stamp before update on public.leads for each row execute function public.leads_status_stamp();

-- ② 방문 수 (페이지·유입 경로·키워드별 하루 합계만 저장 — 개인 정보 없음) --------------------
create table if not exists public.visit_daily (
  day date not null,
  path text not null,
  source text not null default 'direct',
  keyword text not null default '',
  views integer not null default 0,
  visitors integer not null default 0,
  primary key (day, path, source, keyword)
);
alter table public.visit_daily enable row level security;
revoke all on public.visit_daily from anon;
grant select on public.visit_daily to authenticated;
drop policy if exists "visit: dev read" on public.visit_daily;
create policy "visit: dev read" on public.visit_daily for select to authenticated using (public.is_dev());

-- 고객 화면이 페이지를 열 때 부름 (하루 합계 +1). 값은 짧게 잘라서 저장
create or replace function public.track_visit(p_path text, p_source text, p_keyword text, p_new boolean)
returns void language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'Asia/Seoul')::date;
        pth text := left(coalesce(nullif(regexp_replace(p_path, '[^a-zA-Z0-9/._-]', '', 'g'), ''), '/'), 40);
        src text := case when p_source in ('naver_ad', 'naver', 'google', 'daum', 'kakao', 'instagram', 'youtube', 'direct', 'other') then p_source else 'other' end;
        kw text := left(btrim(regexp_replace(coalesce(p_keyword, ''), '[\r\n\t<>]', ' ', 'g')), 40);
begin
  insert into public.visit_daily (day, path, source, keyword, views, visitors)
  values (d, pth, src, kw, 1, case when p_new then 1 else 0 end)
  on conflict (day, path, source, keyword)
  do update set views = visit_daily.views + 1, visitors = visit_daily.visitors + (case when p_new then 1 else 0 end);
end $$;
revoke all on function public.track_visit(text, text, text, boolean) from public;
grant execute on function public.track_visit(text, text, text, boolean) to anon, authenticated;

-- ③ 월별 광고비 (분석 화면에서 개발자가 입력 → 신청 1건당·계약 1건당 비용 계산) ---------
create table if not exists public.monthly_costs (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),
  ad_cost integer not null default 0,
  memo text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.monthly_costs enable row level security;
revoke all on public.monthly_costs from anon;
grant select, insert, update, delete on public.monthly_costs to authenticated;
drop policy if exists "costs: dev all" on public.monthly_costs;
create policy "costs: dev all" on public.monthly_costs for all to authenticated using (public.is_dev()) with check (public.is_dev());

-- 홈서버 읽기 전용 계정(015)이 있으면 백업·개발 복사에 포함
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'sync_reader') then
    grant select on public.visit_daily, public.monthly_costs to sync_reader;
    drop policy if exists "sync_reader: read" on public.visit_daily;
    create policy "sync_reader: read" on public.visit_daily for select to sync_reader using (true);
    drop policy if exists "sync_reader: read" on public.monthly_costs;
    create policy "sync_reader: read" on public.monthly_costs for select to sync_reader using (true);
  end if;
end $$;

-- 18) 상담 배정 ---------------------------------------------------------------

-- 1) 관리자: 휴대폰(배정 문자용) · 배정 대상 여부 · 배정 순서
alter table public.admins add column if not exists phone text not null default '';
alter table public.admins add column if not exists assign_on boolean not null default false;
alter table public.admins add column if not exists assign_order integer not null default 100;
alter table public.admins drop constraint if exists admins_perms_check;
alter table public.admins add constraint admins_perms_check check (perms <@ array['cars','used','leads','leads_all','sms','design','info']::text[]);

-- 2) 상담: 담당자 계정
alter table public.leads add column if not exists assignee_id uuid;
create index if not exists leads_assignee_idx on public.leads (assignee_id, created_at desc);

-- 3) 설정: 자동 배정 켜기 · 담당자에게 문자 · 마지막으로 배정한 사람
alter table public.settings add column if not exists auto_assign boolean not null default false;
alter table public.settings add column if not exists assign_sms boolean not null default true;
alter table public.settings add column if not exists assign_last uuid;

create or replace function public.staff_name(p uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(memo), ''), split_part(email, '@', 1)) from public.admins where user_id = p;
$$;

-- 배정 순서에서 다음 사람 (마지막 배정한 사람 다음, 끝이면 처음으로)
create or replace function public.next_assignee()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare pool uuid[]; last uuid; i int;
begin
  select array_agg(user_id order by assign_order, created_at) into pool from public.admins where assign_on;
  if pool is null then return null; end if;
  select assign_last into last from public.settings where id = 1;
  i := array_position(pool, last);
  return pool[case when i is null or i >= array_length(pool, 1) then 1 else i + 1 end];
end $$;

-- 새 상담: 자동 배정 (막힌 신청 제외, 같은 번호의 최근 상담이 있으면 같은 담당자에게)
create or replace function public.leads_auto_assign()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.settings; who uuid;
begin
  if new.assignee_id is not null or new.sms_status = 'blocked_ip' then return new; end if;
  select * into s from public.settings where id = 1;
  if not coalesce(s.auto_assign, false) then return new; end if;
  select l.assignee_id into who from public.leads l
   join public.admins a on a.user_id = l.assignee_id
   where l.phone = new.phone and l.assignee_id is not null and l.created_at > now() - interval '90 days'
   order by l.created_at desc limit 1;
  if who is null then
    who := public.next_assignee();
    if who is not null then update public.settings set assign_last = who where id = 1; end if;
  end if;
  new.assignee_id := who;
  return new;
end $$;
drop trigger if exists leads_auto_assign on public.leads;
drop trigger if exists leads_a_auto_assign on public.leads;
-- 이름이 a로 시작해야 담당자 이름 넣기보다 먼저 실행됨
create trigger leads_a_auto_assign before insert on public.leads for each row execute function public.leads_auto_assign();

-- 담당자 이름을 같이 저장 (분석·엑셀용)
create or replace function public.leads_assignee_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id then
    if new.assignee_id is not null then new.assignee := coalesce(public.staff_name(new.assignee_id), new.assignee);
    elsif tg_op = 'UPDATE' then new.assignee := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_assignee_name on public.leads;
create trigger leads_assignee_name before insert or update on public.leads for each row execute function public.leads_assignee_name();

-- 배정 문자: ① 새 상담 문자가 나갈 때(대기열에 들어갈 때) 담당자에게도  ② 나중에 담당자를 바꾸면 새 담당자에게
create or replace function public.leads_assign_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.settings; ph text; body text;
begin
  if new.assignee_id is null then return new; end if;
  select * into s from public.settings where id = 1;
  if not (coalesce(s.assign_sms, true) and coalesce(s.sms_enabled, false)) then return new; end if;
  if not (
       (old.sms_status = 'pending' and new.sms_status = 'queued')                                       -- ① 자동 배정된 새 상담
    or (new.assignee_id is distinct from old.assignee_id and new.sms_status <> 'pending' and new.sms_status <> 'blocked_ip')  -- ② 수동 배정
  ) then return new; end if;
  select regexp_replace(phone, '[^0-9]', '', 'g') into ph from public.admins where user_id = new.assignee_id;
  if ph is null or ph !~ '^0[0-9]{8,10}$' then return new; end if;
  if old.sms_status = 'pending' and ph = any(coalesce(s.sms_recipients, '{}')) then return new; end if;  -- 이미 상담 문자를 받는 번호면 생략
  body := '[배정] ' || new.name || ' ' || regexp_replace(new.phone, '^(\d{3})(\d{3,4})(\d{4})$', '\1-\2-\3') || ' ' || coalesce(new.car_name, '');
  insert into public.sms_outbox (lead_id, kind, recipients, body) values (null, 'alert', array[ph], left(body, 80));
  return new;
end $$;
drop trigger if exists leads_assign_notify on public.leads;
create trigger leads_assign_notify after update on public.leads for each row execute function public.leads_assign_notify();

-- 4) 누가 어떤 상담을 보나
--    개발자·'전체 상담·배정' 권한: 전체 / '상담 목록' 권한: 본인 배정만 / '문자 설정' 권한: 건수 확인용으로 전체 읽기
drop policy if exists "leads: perm read" on public.leads;
create policy "leads: perm read" on public.leads for select to authenticated
  using (public.has_perm('leads_all') or public.has_perm('sms') or (public.has_perm('leads') and assignee_id = auth.uid()));
drop policy if exists "leads: perm update" on public.leads;
create policy "leads: perm update" on public.leads for update to authenticated
  using (public.has_perm('leads_all') or (public.has_perm('leads') and assignee_id = auth.uid()))
  with check (public.has_perm('leads_all') or (public.has_perm('leads') and assignee_id = auth.uid()));

-- 설정 저장: '전체 상담·배정' 권한도 (자동 배정 켜기·배정 문자) 저장할 수 있게
drop policy if exists "settings: perm update" on public.settings;
create policy "settings: perm update" on public.settings for update to authenticated
  using (public.has_perm('sms') or public.has_perm('design') or public.has_perm('info') or public.has_perm('leads_all'))
  with check (public.has_perm('sms') or public.has_perm('design') or public.has_perm('info') or public.has_perm('leads_all'));

-- 5) 배정할 사람 목록 (관리자 누구나 이름은 볼 수 있음)
create or replace function public.staff_list()
returns table (user_id uuid, name text, assign_on boolean, assign_order integer, has_phone boolean)
language sql stable security definer set search_path = public as $$
  select a.user_id, public.staff_name(a.user_id), a.assign_on, a.assign_order, a.phone ~ '[0-9]{9,}'
  from public.admins a where public.is_admin() order by a.assign_order, a.created_at;
$$;
grant execute on function public.staff_list() to authenticated;

-- 개발자: 관리자별 휴대폰·배정 대상·순서
create or replace function public.admin_set_staff(p_user uuid, p_phone text, p_assign_on boolean, p_order integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_dev() then raise exception '개발자만 바꿀 수 있어요'; end if;
  update public.admins set phone = left(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 11),
    assign_on = coalesce(p_assign_on, false), assign_order = coalesce(p_order, 100) where user_id = p_user;
end $$;
revoke all on function public.admin_set_staff(uuid, text, boolean, integer) from public, anon;
grant execute on function public.admin_set_staff(uuid, text, boolean, integer) to authenticated;

-- 6) 설정 보호: 자동 배정·배정 문자는 '전체 상담·배정' 권한, 마지막 배정 기록은 서버만
create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap, new.alert_enabled, new.alert_recipients, new.sms_low_balance)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap, old.alert_enabled, old.alert_recipients, old.sms_low_balance)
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
  if (new.auto_assign, new.assign_sms) is distinct from (old.auto_assign, old.assign_sms)
     and not public.has_perm('leads_all') then raise exception '상담 배정 권한이 없어요'; end if;
  if new.alert_sent is distinct from old.alert_sent then new.alert_sent := old.alert_sent; end if; -- 기록은 서버만
  new.sms_worker_seen := old.sms_worker_seen; new.sms_worker_ip := old.sms_worker_ip;              -- 홈서버 기록
  new.sms_balance := old.sms_balance; new.sms_balance_at := old.sms_balance_at;
  new.assign_last := old.assign_last;
  return new;
end $$;

-- 20단계: SK 다이렉트 빠른배송 신차 → 즉시출고 자동 연동
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.cars add column if not exists sk_prod_id text;   -- SK 다이렉트 상품번호 (직접 등록한 차는 비어 있음)
alter table public.cars add column if not exists source text not null default 'manual'; -- manual | skdirect
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cars_sk_prod_id_key') then
    alter table public.cars add constraint cars_sk_prod_id_key unique (sk_prod_id);
  end if;
end $$;
-- 21단계: SK 다이렉트 신차 전체(신차 장기렌트) + 빠른배송(즉시출고) + 상세 정보 + 직접 올린 사진 유지
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.cars add column if not exists sk_model_id text;                         -- SK 모델 번호
alter table public.cars add column if not exists sk_fast boolean not null default false;   -- SK 빠른배송 차인지
alter table public.cars add column if not exists sk_info jsonb not null default '{}'::jsonb; -- 상세 페이지용 (사양·사진 후보·계약 조건)
alter table public.cars add column if not exists image_custom boolean not null default false; -- 관리자가 직접 고른·올린 사진 (SK 갱신 때 안 덮어씀)
-- 22단계: 실적 숫자 = 관리자가 넣은 시작 숫자 + 실제 상담·출고 건수 (자동으로 늘어남)
--  누적 견적 상담 = 시작 숫자(stat_quotes) + 홈페이지로 들어온 상담 수 (막힌 신청 제외)
--  누적 출고     = 시작 숫자(stat_total)  + 진행 상태가 '계약' 또는 '출고'인 상담 수
--  이번 달 출고  = 시작 숫자(stat_month)  + 이번 달에 '계약'·'출고'로 바뀐 상담 수
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours,
         side_mode, side_tag, side_title, side_desc, side_points, side_btn, tv_title,
         privacy_name, privacy_phone, privacy_email,
         (select count(*) from public.leads l where coalesce(l.sms_status, '') <> 'blocked_ip')::int as live_quotes,
         (select count(*) from public.leads l where l.status in ('contracted', 'delivered'))::int as live_delivered,
         (select count(*) from public.leads l where l.status in ('contracted', 'delivered')
            and l.contracted_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')::int as live_month
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
-- 23단계: 관리자 화면에서 바로 관리자 계정 만들기 (아이디·비밀번호·이름·메뉴)
-- 운영(newcar-landing)·개발(newcar-dev) 둘 다 실행. 여러 번 실행해도 안전
-- 개발자 계정만 쓸 수 있어요. 이미 있는 아이디면 비밀번호는 그대로 두고 권한·이름만 맞춰요
create or replace function public.admin_create_user(p_email text, p_password text, p_role text, p_memo text, p_perms text[])
returns text language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; mail text := lower(trim(p_email)); made boolean := false;
begin
  if not public.is_dev() then raise exception '개발자만 관리자를 추가할 수 있어요'; end if;
  if p_role not in ('dev', 'sales') then raise exception '등급이 올바르지 않아요'; end if;
  if mail !~ '^[a-z0-9._-]+@[a-z0-9.-]+$' then raise exception '아이디는 영문 소문자·숫자로 넣어 주세요'; end if;
  select id into uid from auth.users where lower(email) = mail;
  if uid is null then
    if p_password is null or length(p_password) < 8 or p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then
      raise exception '비밀번호는 8자 이상, 영문과 숫자를 섞어 주세요';
    end if;
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
            extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
            'email', now(), now(), now());
    made := true;
  end if;
  if uid = auth.uid() and p_role <> 'dev' then raise exception '내 계정의 등급은 바꿀 수 없어요'; end if;
  insert into public.admins (user_id, role, email, memo, perms)
  values (uid, p_role, mail, nullif(trim(p_memo), ''), coalesce(p_perms, '{cars,leads}'))
  on conflict (user_id) do update set role = excluded.role, email = excluded.email,
    memo = coalesce(excluded.memo, public.admins.memo), perms = excluded.perms;
  return case when made then 'created' else 'existing' end;
end $$;
revoke all on function public.admin_create_user(text, text, text, text, text[]) from public, anon;
grant execute on function public.admin_create_user(text, text, text, text, text[]) to authenticated;

-- 상담 목록 [문자 보내기]: 배정한 판매자 휴대폰으로 상담 내용을 문자로 보냄 (전체 상담·배정 권한)
create or replace function public.lead_send_assign(p_lead uuid)
returns text language plpgsql security definer set search_path = public as $$
declare l public.leads; ph text; who text; body text;
begin
  if not (public.is_dev() or public.has_perm('leads_all')) then raise exception '상담 배정 권한이 있어야 보낼 수 있어요'; end if;
  select * into l from public.leads where id = p_lead;
  if l.id is null then raise exception '상담을 찾지 못했어요'; end if;
  if l.assignee_id is null then raise exception '먼저 담당자를 정해 주세요'; end if;
  select regexp_replace(phone, '[^0-9]', '', 'g'), public.staff_name(user_id) into ph, who from public.admins where user_id = l.assignee_id;
  if ph is null or ph !~ '^0[0-9]{8,10}$' then raise exception '%님의 휴대폰 번호가 없어요. 관리자 계정에서 넣어 주세요', coalesce(who, '담당자'); end if;
  body := '[배정] ' || l.name || ' ' || regexp_replace(l.phone, '^(\d{3})(\d{3,4})(\d{4})$', '\1-\2-\3') || ' ' || coalesce(nullif(l.car_name, '상담 후 결정'), '차종 미정')
          || coalesce(' / ' || nullif(left(l.memo, 40), ''), '');
  insert into public.sms_outbox (lead_id, kind, recipients, body) values (null, 'alert', array[ph], left(body, 90));
  return who;
end $$;
revoke all on function public.lead_send_assign(uuid) from public, anon;
grant execute on function public.lead_send_assign(uuid) to authenticated;
-- 24단계: 담당자 문자는 기본으로 끔 (고객 상담 문자는 대표번호 한 곳만, 판매자는 아이디로 들어와 확인)
-- 관리자 > 상담 목록 > 상담 배정 칸의 "담당자에게도 문자"로 다시 켤 수 있어요. 여러 번 실행해도 안전
alter table public.settings alter column assign_sms set default false;
update public.settings set assign_sms = false where id = 1;
-- 025 누가 등록·수정·삭제했는지: 차량 데이터 안에 바로 남김 (따로 쌓이는 기록 표 없음)
-- 신차(cars)·중고렌트(used_cars): 등록자 / 마지막 수정자 / 삭제자·삭제 시각
-- 삭제는 실제로 지우지 않고 "삭제됨"으로 표시 (홈페이지에서는 안 보이고, 관리자 화면에서 되살릴 수 있음)
-- 상담(leads): 마지막으로 진행 상태·담당자를 바꾼 사람
-- 개발 DB(newcar-dev) → 운영 DB(newcar-landing) 순서로 SQL Editor에서 Run

alter table public.cars
  add column if not exists created_by text not null default '',
  add column if not exists updated_by text not null default '',
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text not null default '';
alter table public.used_cars
  add column if not exists created_by text not null default '',
  add column if not exists updated_by text not null default '',
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text not null default '';
alter table public.leads
  add column if not exists updated_by text not null default '';

-- 지금 일하는 사람 이름: 관리자 이름 / 홈서버(자동) / SQL 직접 실행
create or replace function public.actor_name()
returns text language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is not null then coalesce((select coalesce(nullif(memo, ''), split_part(coalesce(email, ''), '@', 1)) from public.admins where user_id = auth.uid()), '관리자')
    when coalesce(auth.role(), '') = 'service_role' then '홈서버(자동)'
    else 'SQL 직접 실행' end;
$$;

-- 등록·수정할 때 이름 찍기 + 삭제된 차는 다시 노출되지 않게
create or replace function public.stamp_who()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.skip_log', true) = 'on' then return new; end if;  -- 홈서버가 밤마다 개발 DB를 맞출 때는 그대로
  if tg_op = 'INSERT' then
    new.created_by := public.actor_name();
  elsif auth.uid() is not null and (new.deleted_at is not distinct from old.deleted_at or (old.deleted_at is not null and new.deleted_at is null)) then
    new.updated_by := public.actor_name();   -- 사람이 고치거나 되살린 것만 (홈서버 자동 갱신은 마지막 수정자를 덮지 않음)
  end if;
  if new.deleted_at is not null then new.visible := false; end if;           -- 삭제된 차는 자동 갱신이 와도 계속 숨김
  return new;
end $$;

-- 삭제 → "삭제됨" 표시로 바꿈 (진짜로 지우려면: begin; set local app.hard_delete = 'on'; delete ...; commit;)
create or replace function public.soft_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.hard_delete', true) = 'on' or current_setting('app.skip_log', true) = 'on' then return old; end if;
  if old.deleted_at is not null then return null; end if;
  execute format('update %I.%I set deleted_at = now(), deleted_by = $1, visible = false where id = $2', tg_table_schema, tg_table_name)
    using public.actor_name(), old.id;
  return null;  -- 실제 삭제는 하지 않음
end $$;

drop trigger if exists cars_who on public.cars;
create trigger cars_who before insert or update on public.cars for each row execute function public.stamp_who();
drop trigger if exists cars_soft_delete on public.cars;
create trigger cars_soft_delete before delete on public.cars for each row execute function public.soft_delete();
drop trigger if exists used_cars_who on public.used_cars;
create trigger used_cars_who before insert or update on public.used_cars for each row execute function public.stamp_who();
drop trigger if exists used_cars_soft_delete on public.used_cars;
create trigger used_cars_soft_delete before delete on public.used_cars for each row execute function public.soft_delete();

-- 상담: 진행 상태·담당자를 바꾼 사람
create or replace function public.stamp_lead_who()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.skip_log', true) = 'on' or auth.uid() is null then return new; end if;
  if new.status is distinct from old.status or new.assignee_id is distinct from old.assignee_id or new.assignee is distinct from old.assignee then
    new.updated_by := public.actor_name();
  end if;
  return new;
end $$;
drop trigger if exists leads_who on public.leads;
create trigger leads_who before update on public.leads for each row execute function public.stamp_lead_who();

-- 되살리기: 삭제 표시를 지움 (노출은 꺼진 채로 돌아오니, 확인하고 켜면 됨)
-- (관리자 화면에서 deleted_at 을 비우는 update 로 처리. 권한은 기존 차량 수정 권한 그대로)
-- 026 엔카 연동 점검 결과: 홈서버가 30분마다 판매자별 숫자를 보내고, 관리자 화면 중고렌트에서 봄
-- 중고렌트 메뉴 권한이 있는 사람(판매자 포함)은 모두 볼 수 있음 / 쓰기는 홈서버만
-- 개발 DB(newcar-dev) → 운영 DB(newcar-landing) 순서로 SQL Editor에서 Run (전체 선택 후 Run)

create table if not exists public.sync_report (
  seller_id text primary key,
  seller_name text not null default '',
  checked_at timestamptz,            -- 홈서버가 엔카를 마지막으로 확인한 시각
  encar int not null default 0,      -- 엔카 판매중
  sale int not null default 0,       -- 홈페이지에 올림
  skip_rent int not null default 0,  -- 일반 판매(월 납입금 없음)
  skip_new int not null default 0,   -- 신차 매물
  dup int not null default 0,        -- 같은 차량번호 중복
  pending int not null default 0,    -- 올릴 차례 기다림
  error int not null default 0,      -- 올리기 실패
  missing int,                       -- 올렸는데 홈페이지에 판매중으로 안 보임 (확인 못 했으면 비어 있음)
  sold_total int not null default 0, -- 판매완료 누적
  missing_ids text[] not null default '{}',
  pending_ids text[] not null default '{}',
  error_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.sync_report enable row level security;
revoke all on public.sync_report from anon;
grant select on public.sync_report to authenticated;
drop policy if exists "sync_report: used perm read" on public.sync_report;
create policy "sync_report: used perm read" on public.sync_report for select to authenticated using (public.has_perm('used'));

-- SK 즉시출고(신차) 연동 점검: 홈페이지 서버가 SK 목록을 맞출 때마다(6시간) 한 줄로 저장
create table if not exists public.sk_report (
  id int primary key default 1 check (id = 1),
  checked_at timestamptz,
  sk_total int not null default 0,     -- SK 다이렉트 빠른배송 목록
  shown int not null default 0,        -- 홈페이지 신차·즉시출고에 보이는 SK 차
  added int not null default 0,        -- 이번에 새로 들어온 차
  hidden int not null default 0,       -- 이번에 SK에서 사라져 숨긴 차
  held int not null default 0,         -- 한꺼번에 너무 많이 사라져 숨기지 않고 보류한 차
  no_photo int not null default 0,     -- 사진 없는 차
  admin_deleted int not null default 0,-- 관리자 화면에서 삭제한 SK 차 (SK 목록엔 있음)
  missing int not null default 0,      -- SK 목록에 있는데 홈페이지에 안 보이는 차 (삭제 제외)
  missing_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.sk_report enable row level security;
revoke all on public.sk_report from anon;
grant select on public.sk_report to authenticated;
drop policy if exists "sk_report: cars perm read" on public.sk_report;
create policy "sk_report: cars perm read" on public.sk_report for select to authenticated using (public.has_perm('cars'));

-- 027: SK 연동 차 금액·조건 잠금
-- 관리자가 SK 연동 차의 금액·조건을 직접 고치면 sk_locked = true → 홈서버 6시간 갱신 때 그 칸들을 덮어쓰지 않음
-- (재고·노출·사진 후보는 계속 SK에 맞춤). 잠금을 풀면 다음 갱신 때 SK 값으로 돌아감.
alter table public.cars add column if not exists sk_locked boolean not null default false;
