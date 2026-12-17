-- 18단계: 상담 배정 (수동·자동 순서 배정, 판매자는 본인 배정 상담만, 배정 문자)
-- 개발(newcar-dev)에서 먼저 실행 → 확인 후 운영(newcar-landing)에도 실행. 여러 번 실행해도 안전
-- ⚠️ 실행 후 '상담 목록' 권한만 있는 관리자는 "본인에게 배정된 상담"만 보여요.
--    형님처럼 전체를 봐야 하는 분은 관리자 계정에서 '전체 상담·배정' 권한을 체크해 주세요.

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
