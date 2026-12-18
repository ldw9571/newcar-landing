-- 21단계: SK 다이렉트 신차 전체(신차 장기렌트) + 빠른배송(즉시출고) + 상세 정보 + 직접 올린 사진 유지
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.cars add column if not exists sk_model_id text;                         -- SK 모델 번호
alter table public.cars add column if not exists sk_fast boolean not null default false;   -- SK 빠른배송 차인지
alter table public.cars add column if not exists sk_info jsonb not null default '{}'::jsonb; -- 상세 페이지용 (사양·사진 후보·계약 조건)
alter table public.cars add column if not exists image_custom boolean not null default false; -- 관리자가 직접 고른·올린 사진 (SK 갱신 때 안 덮어씀)
