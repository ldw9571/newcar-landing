-- 5단계 변경: 테마 5종 (블루 · 아이스 라이트 · 차콜 · 모노 · 다크)
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.settings drop constraint if exists settings_theme_check;
alter table public.settings add constraint settings_theme_check
  check (theme in ('blue', 'ice', 'charcoal', 'mono', 'midnight'));
