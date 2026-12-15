-- 4단계 변경: 큰 영상 자리를 배너처럼 여러 개(최대 5개) 넘기기
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

alter table public.settings add column if not exists video_main_list jsonb not null default '[]'::jsonb;

alter table public.settings drop constraint if exists settings_video_list_check;
alter table public.settings add constraint settings_video_list_check
  check (jsonb_typeof(video_main_list) = 'array' and jsonb_array_length(video_main_list) <= 5);

-- 지금 있는 큰 영상 1개를 목록 첫 번째로 옮겨 두기 (목록이 비어 있을 때만)
update public.settings
   set video_main_list = jsonb_build_array(jsonb_build_object('id', video_main_id, 'title', video_main_title))
 where id = 1 and video_main_list = '[]'::jsonb and video_main_id <> '';

create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title, video_main_list
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
