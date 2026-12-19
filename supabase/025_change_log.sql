-- 025 변경 기록: 누가·언제·무엇을 등록/수정/삭제했는지 DB가 자동으로 남김
-- 대상: 신차(cars), 중고렌트(used_cars), 상담(leads: 진행 상태·담당자·삭제), 관리자 계정(admins)
-- 사람이 한 일(관리자 화면)은 전부, 홈서버 자동 작업은 추가·삭제만 남김 (6시간·30분 갱신은 너무 많아서 뺌)
-- 개발 DB(newcar-dev) → 운영 DB(newcar-landing) 순서로 SQL Editor에서 Run

create table if not exists public.change_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  tbl text not null,                 -- cars | used_cars | leads | admins
  row_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor uuid,                        -- 관리자 계정 (비어 있으면 홈서버 자동 작업이나 SQL 직접 실행)
  actor_name text not null default '',
  label text not null default '',    -- 사람이 알아볼 이름 (예: 기아 셀토스, 고객 이름)
  changed text[] not null default '{}', -- 바뀐 칸 이름 (수정일 때)
  before jsonb,                      -- 바뀌기 전 (삭제 때는 되살리기에 씀)
  after jsonb
);
create index if not exists change_log_at_idx on public.change_log (at desc);
create index if not exists change_log_row_idx on public.change_log (tbl, row_id, at desc);

alter table public.change_log enable row level security;
drop policy if exists "change_log: dev read" on public.change_log;
create policy "change_log: dev read" on public.change_log for select to authenticated using (public.is_dev());
-- 쓰기는 아래 트리거만 (화면에서 직접 쓰거나 고칠 수 없음)
revoke insert, update, delete on public.change_log from anon, authenticated;
-- 홈서버 매일 백업(읽기 전용 계정)이 기록도 같이 백업
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'sync_reader') then
    grant select on public.change_log to sync_reader;
    drop policy if exists "sync_reader: read" on public.change_log;
    create policy "sync_reader: read" on public.change_log for select to sync_reader using (true);
  end if;
end $$;

create or replace function public.log_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  who text := '';
  o jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  n jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  keys text[] := '{}';
  lbl text;
  rid text;
begin
  -- 홈서버가 밤마다 개발 DB를 운영과 맞출 때는 기록하지 않음
  if current_setting('app.skip_log', true) = 'on' then return null; end if;
  -- 홈서버(서비스 키)·SQL 직접 실행은 추가·삭제만
  if uid is null and tg_op = 'UPDATE' then return null; end if;
  if uid is not null then
    select coalesce(nullif(memo, ''), split_part(coalesce(email, ''), '@', 1)) into who from public.admins where user_id = uid;
  elsif coalesce(auth.role(), '') = 'service_role' then who := '홈서버(자동)';
  else who := 'SQL 직접 실행';
  end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(k order by k), '{}') into keys
      from jsonb_object_keys(n) k
     where k not in ('updated_at') and (o -> k) is distinct from (n -> k);
    if cardinality(keys) = 0 then return null; end if;
    -- 수정은 바뀐 칸만 전/후로 저장 (줄 전체를 매번 복사하지 않아 가볍게)
    select jsonb_object_agg(k, o -> k), jsonb_object_agg(k, n -> k) into o, n from unnest(keys) k;
  end if;

  if tg_table_name = 'leads' then
    -- 상담은 진행 상태·담당자가 바뀔 때와 삭제만 (개인정보는 삭제 때만 통째로 보관)
    if tg_op = 'UPDATE' and not (keys && array['status', 'assignee_id', 'assignee']) then return null; end if;
    if tg_op = 'INSERT' then return null; end if;
    if tg_op = 'UPDATE' then
      o := jsonb_build_object('status', o -> 'status', 'assignee', o -> 'assignee', 'assignee_id', o -> 'assignee_id');
      n := jsonb_build_object('status', n -> 'status', 'assignee', n -> 'assignee', 'assignee_id', n -> 'assignee_id');
    end if;
    lbl := concat_ws(' · ', r ->> 'name', r ->> 'car_name');
  elsif tg_table_name = 'cars' then
    lbl := concat_ws(' ', r ->> 'brand', r ->> 'name');
  elsif tg_table_name = 'used_cars' then
    lbl := coalesce(nullif(r ->> 'title', ''), concat_ws(' ', r ->> 'manufacturer', r ->> 'model'));
  elsif tg_table_name = 'admins' then
    lbl := concat_ws(' · ', nullif(r ->> 'memo', ''), split_part(coalesce(r ->> 'email', ''), '@', 1));
  end if;
  rid := coalesce(r ->> 'id', r ->> 'user_id', '');

  insert into public.change_log (tbl, row_id, action, actor, actor_name, label, changed, before, after)
  values (tg_table_name, rid, lower(tg_op), uid, coalesce(who, ''), coalesce(lbl, ''), keys, o, n);
  return null;
end $$;

drop trigger if exists cars_log on public.cars;
create trigger cars_log after insert or update or delete on public.cars for each row execute function public.log_change();
drop trigger if exists used_cars_log on public.used_cars;
create trigger used_cars_log after insert or update or delete on public.used_cars for each row execute function public.log_change();
drop trigger if exists leads_log on public.leads;
create trigger leads_log after update or delete on public.leads for each row execute function public.log_change();
drop trigger if exists admins_log on public.admins;
create trigger admins_log after insert or update or delete on public.admins for each row execute function public.log_change();

-- 지운 신차·중고를 기록에서 되살리기 (개발자만)
create or replace function public.restore_deleted(p_log bigint)
returns text language plpgsql security definer set search_path = public as $$
declare g public.change_log;
begin
  if not public.is_dev() then raise exception 'not allowed'; end if;
  select * into g from public.change_log where id = p_log;
  if g.id is null or g.action <> 'delete' or g.before is null then raise exception '되살릴 수 있는 삭제 기록이 아니에요'; end if;
  if g.tbl = 'cars' then
    if exists (select 1 from public.cars where id = (g.before ->> 'id')::uuid) then raise exception '이미 있는 차예요'; end if;
    insert into public.cars select * from jsonb_populate_record(null::public.cars, g.before);
  elsif g.tbl = 'used_cars' then
    if exists (select 1 from public.used_cars where id = (g.before ->> 'id')::uuid) then raise exception '이미 있는 차예요'; end if;
    insert into public.used_cars select * from jsonb_populate_record(null::public.used_cars, g.before);
  else
    raise exception '신차·중고렌트만 되살릴 수 있어요';
  end if;
  return g.label;
end $$;
revoke all on function public.restore_deleted(bigint) from public, anon;
grant execute on function public.restore_deleted(bigint) to authenticated;
