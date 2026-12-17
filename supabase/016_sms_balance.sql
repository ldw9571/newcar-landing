-- 16단계: 문자 잔액 미리 알림 + 관리자 화면 경고
-- 홈서버가 솔라피 잔액을 몇 시간마다 알려 줌 → 기준(기본 3,000원) 아래면 받는 번호·알림 번호로 하루 1번 문자
-- 운영(newcar-landing)에서 실행. 개발(newcar-dev)에도 실행해 두면 개발 사이트에서도 똑같이 보임. 여러 번 실행해도 안전
alter table public.settings add column if not exists sms_balance integer;            -- 솔라피 잔액(원, 포인트 포함)
alter table public.settings add column if not exists sms_balance_at timestamptz;     -- 마지막 확인 시각
alter table public.settings add column if not exists sms_low_balance integer not null default 3000;  -- 이 금액 아래면 알림

-- 홈서버: 잔액 알리기 (낮으면 오늘 처음일 때만 알림 문자를 보낼 문자 목록에 넣음)
create or replace function public.sms_balance_report(p_token text, p_balance integer)
returns text language plpgsql security definer set search_path = public as $$
declare s public.settings; day text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD'); r text[];
begin
  if not public.sms_token_ok(p_token) then raise exception 'bad token'; end if;
  update public.settings set sms_balance = p_balance, sms_balance_at = now() where id = 1 returning * into s;
  if p_balance is null or p_balance >= s.sms_low_balance then return 'ok'; end if;
  if coalesce(s.alert_sent ->> 'low_balance', '') = day then return 'already'; end if;
  select array(select distinct x from unnest(coalesce(s.sms_recipients, '{}') || coalesce(s.alert_recipients, '{}')) x where x <> '') into r;
  if array_length(r, 1) is null then return 'no_recipient'; end if;
  update public.settings set alert_sent = alert_sent || jsonb_build_object('low_balance', day) where id = 1;
  insert into public.sms_outbox (kind, recipients, body)
  values ('alert', r, '[홈페이지] 상담 문자 잔액 ' || to_char(p_balance, 'FM999,999,990') || '원 남음. 솔라피에서 충전해 주세요 (약 ' || (p_balance / 20) || '건)');
  return 'alerted';
end $$;
grant execute on function public.sms_balance_report(text, integer) to anon, authenticated;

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
  if new.alert_sent is distinct from old.alert_sent then new.alert_sent := old.alert_sent; end if; -- 기록은 서버만
  new.sms_worker_seen := old.sms_worker_seen; new.sms_worker_ip := old.sms_worker_ip;              -- 홈서버 기록
  new.sms_balance := old.sms_balance; new.sms_balance_at := old.sms_balance_at;
  return new;
end $$;
