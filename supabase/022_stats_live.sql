-- 22단계: 실적 숫자 = 관리자가 넣은 시작 숫자 + 실제 상담·출고 건수 (자동으로 늘어남)
--  누적 견적 상담 = 시작 숫자(stat_quotes) + 홈페이지로 들어온 상담 수 (막힌 신청 제외)
--  누적 출고     = 시작 숫자(stat_total)  + 진행 상태가 '계약' 또는 '출고'인 상담 수
--  이번 달 출고  = 시작 숫자(stat_month)  + 이번 달에 '계약'·'출고'로 바뀐 상담 수
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list,
         brand, brand_partner, dealer_badge, phone, company_name, ceo, biz_no, address, hours,
         side_mode, side_tag, side_title, side_desc, side_points, side_btn, tv_title,
         privacy_name, privacy_phone, privacy_email,
         (select count(*) from public.leads l where coalesce(l.sms_status, '') <> 'blocked_ip')::int as live_quotes,
         (select count(*) from public.leads l where l.status in ('contracted', 'delivered'))::int as live_delivered,
         (select count(*) from public.leads l where l.status in ('contracted', 'delivered')
            and l.contracted_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')::int as live_month
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
