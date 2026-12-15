-- 2단계 변경: 테마 3종(blue / mono / midnight) + 실적 숫자
-- 이미 schema.sql을 실행한 프로젝트에서 SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

alter table public.settings drop constraint if exists settings_theme_check;
update public.settings set theme = case theme when 'dark' then 'midnight' when 'bright' then 'blue' else theme end;
alter table public.settings alter column theme set default 'blue';
alter table public.settings add constraint settings_theme_check check (theme in ('blue', 'mono', 'midnight'));

alter table public.settings add column if not exists show_stats boolean not null default false;
alter table public.settings add column if not exists stat_quotes integer not null default 0 check (stat_quotes >= 0);
alter table public.settings add column if not exists stat_month integer not null default 0 check (stat_month >= 0);
alter table public.settings add column if not exists stat_total integer not null default 0 check (stat_total >= 0);

-- 고객 화면이 읽는 공개 정보: 테마 + 실적 숫자 (문자 번호 등은 여전히 비공개)
create or replace view public.site_public as
  select theme, show_stats, stat_quotes, stat_month, stat_total from public.settings where id = 1;
grant select on public.site_public to anon, authenticated;
