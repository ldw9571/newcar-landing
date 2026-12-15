-- 8단계 변경: 악용 방지에 걸리면 개발자에게 알림 문자 (종류별 하루 1번)
-- 007 다음에 SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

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
