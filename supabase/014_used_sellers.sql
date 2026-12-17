-- 14단계 변경: 중고렌트 차량이 어느 엔카 판매자 계정에서 왔는지 (관리자만 보임)
-- 손님 화면에서 읽는 used_cars 표와 따로 둬서 고객에게는 노출되지 않음
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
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
