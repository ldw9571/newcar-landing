-- 24단계: 담당자 문자는 기본으로 끔 (고객 상담 문자는 대표번호 한 곳만, 판매자는 아이디로 들어와 확인)
-- 관리자 > 상담 목록 > 상담 배정 칸의 "담당자에게도 문자"로 다시 켤 수 있어요. 여러 번 실행해도 안전
alter table public.settings alter column assign_sms set default false;
update public.settings set assign_sms = false where id = 1;
