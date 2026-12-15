-- 7단계 변경: 판매관리자에게 메뉴별 권한을 개발자가 골라서 주기
-- 006을 먼저 실행한 뒤, SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
-- 권한: cars(차량 관리) · leads(상담 목록) · sms(문자 설정) · design(사이트 디자인) · info(사이트 정보)
-- 개발자(role = 'dev')는 항상 전부 가능. "관리자 계정" 메뉴는 개발자만.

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
