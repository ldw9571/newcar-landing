-- 12단계 변경: 메인 오른쪽 카드(대리점 배너/방송) 문구 + 영상 구역 제목 + 개인정보 보호책임자
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.settings add column if not exists side_mode text not null default 'dealer';
alter table public.settings drop constraint if exists settings_side_mode_check;
alter table public.settings add constraint settings_side_mode_check check (side_mode in ('dealer', 'video'));
alter table public.settings add column if not exists side_tag text not null default 'SK렌터카 정식 대리점';
alter table public.settings add column if not exists side_title text not null default E'SK렌터카\n정식 대리점\n중앙센터';
alter table public.settings add column if not exists side_desc text not null default 'SK렌터카와 정식 계약한 대리점이 견적부터 출고까지 직접 상담합니다.';
alter table public.settings add column if not exists side_points text not null default E'SK렌터카 정식 계약 대리점\n이번 달 특판 조건 바로 안내\n계약부터 출고까지 1:1 전담';
alter table public.settings add column if not exists side_btn text not null default '무료 견적 받기';
alter table public.settings add column if not exists tv_title text not null default '상담 영상';
alter table public.settings add column if not exists privacy_name text not null default '';
alter table public.settings add column if not exists privacy_phone text not null default '';
alter table public.settings add column if not exists privacy_email text not null default '';

create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours,
         side_mode, side_tag, side_title, side_desc, side_points, side_btn, tv_title,
         privacy_name, privacy_phone, privacy_email
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;

create or replace function public.settings_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.sms_enabled, new.sms_recipients, new.sms_format, new.dedupe_hours, new.ip_per_hour, new.daily_cap, new.alert_enabled, new.alert_recipients)
     is distinct from (old.sms_enabled, old.sms_recipients, old.sms_format, old.dedupe_hours, old.ip_per_hour, old.daily_cap, old.alert_enabled, old.alert_recipients)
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
  if new.alert_sent is distinct from old.alert_sent then new.alert_sent := old.alert_sent; end if; -- 기록은 서버만
  return new;
end $$;
