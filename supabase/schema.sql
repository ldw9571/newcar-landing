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
  theme text not null default 'blue' check (theme in ('blue', 'ice', 'charcoal', 'mono', 'midnight')),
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
