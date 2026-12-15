-- 3단계 변경: 방송 영상(유튜브)을 관리자에서 바꾸기
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

alter table public.settings add column if not exists video_main_id text not null default 'WipGGQcNIBs';
alter table public.settings add column if not exists video_main_title text not null default '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!';
alter table public.settings add column if not exists video_shorts_id text not null default 't0Nz3regnoE';
alter table public.settings add column if not exists video_shorts_title text not null default '차찾남 쇼츠';

alter table public.settings drop constraint if exists settings_video_ids_check;
alter table public.settings add constraint settings_video_ids_check
  check (video_main_id ~ '^([A-Za-z0-9_-]{11})?$' and video_shorts_id ~ '^([A-Za-z0-9_-]{11})?$');

create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total,
         video_main_id, video_main_title, video_shorts_id, video_shorts_title
  from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
