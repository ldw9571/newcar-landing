-- 9단계 변경: 여러 페이지 구성 (즉시출고·셀프견적 조건표·견적검증·중고렌트)
-- 008 다음에 SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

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
