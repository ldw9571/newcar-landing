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
