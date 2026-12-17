-- 17단계: 분석용 데이터 쌓기
--  ① 상담 진행 상태·담당자·계약일   ② 방문 수(하루 단위 집계)·유입 경로   ③ 월별 광고비(개발자 입력)
-- 개발(newcar-dev)에서 먼저 실행 → 확인 후 운영(newcar-landing)에도 실행. 여러 번 실행해도 안전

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
