-- 20단계: SK 다이렉트 빠른배송 신차 → 즉시출고 자동 연동
-- SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)
alter table public.cars add column if not exists sk_prod_id text;   -- SK 다이렉트 상품번호 (직접 등록한 차는 비어 있음)
alter table public.cars add column if not exists source text not null default 'manual'; -- manual | skdirect
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cars_sk_prod_id_key') then
    alter table public.cars add constraint cars_sk_prod_id_key unique (sk_prod_id);
  end if;
end $$;
