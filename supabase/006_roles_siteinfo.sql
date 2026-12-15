-- 6단계 변경: 관리자 등급(개발자 / 판매관리자) + 사이트 정보(상호·대표·연락처 등)를 관리자에서 수정
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
-- 지금 등록된 관리자(동우 님)는 자동으로 "개발자"가 됩니다.

-- 1) 관리자 등급 -------------------------------------------------------------
alter table public.admins add column if not exists role text not null default 'dev';
alter table public.admins add column if not exists email text;
alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins add constraint admins_role_check check (role in ('dev', 'sales'));
update public.admins a set email = u.email from auth.users u where u.id = a.user_id and a.email is distinct from u.email;

create or replace function public.is_dev()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'dev');
$$;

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

-- 사이트 설정(문자·디자인·영상·사이트 정보)은 개발자만 수정, 상담 삭제도 개발자만
drop policy if exists "settings: admin update" on public.settings;
drop policy if exists "settings: dev update" on public.settings;
create policy "settings: dev update" on public.settings for update to authenticated using (public.is_dev()) with check (public.is_dev());
drop policy if exists "leads: admin delete" on public.leads;
drop policy if exists "leads: dev delete" on public.leads;
create policy "leads: dev delete" on public.leads for delete to authenticated using (public.is_dev());

-- 2) 사이트 정보 -------------------------------------------------------------
alter table public.settings add column if not exists brand text not null default '중앙센터';
alter table public.settings add column if not exists brand_partner text not null default 'SK렌터카';
alter table public.settings add column if not exists dealer_badge text not null default 'SK렌터카 정식 대리점';
alter table public.settings add column if not exists phone text not null default '0000-0000';
alter table public.settings add column if not exists company_name text not null default '';
alter table public.settings add column if not exists ceo text not null default '';
alter table public.settings add column if not exists biz_no text not null default '';
alter table public.settings add column if not exists address text not null default '';
alter table public.settings add column if not exists hours text not null default '평일 09:00~18:00';

create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
