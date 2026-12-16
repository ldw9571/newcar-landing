-- 11단계 변경: SK 레드 테마 추가 (테마 6종)
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.settings drop constraint if exists settings_theme_check;
alter table public.settings add constraint settings_theme_check
  check (theme in ('blue', 'ice', 'charcoal', 'mono', 'midnight', 'red'));
