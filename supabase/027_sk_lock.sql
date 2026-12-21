-- 027: SK 연동 차 금액·조건 잠금
-- 관리자가 SK 연동 차의 금액·조건을 직접 고치면 sk_locked = true → 홈서버 6시간 갱신 때 그 칸들을 덮어쓰지 않음
-- (재고·노출·사진 후보는 계속 SK에 맞춤). 잠금을 풀면 다음 갱신 때 SK 값으로 돌아감.
alter table public.cars add column if not exists sk_locked boolean not null default false;
