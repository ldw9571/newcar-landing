-- 026 엔카 연동 점검 결과: 홈서버가 30분마다 판매자별 숫자를 보내고, 관리자 화면 중고렌트에서 봄
-- 중고렌트 메뉴 권한이 있는 사람(판매자 포함)은 모두 볼 수 있음 / 쓰기는 홈서버만
-- 개발 DB(newcar-dev) → 운영 DB(newcar-landing) 순서로 SQL Editor에서 Run (전체 선택 후 Run)

create table if not exists public.sync_report (
  seller_id text primary key,
  seller_name text not null default '',
  checked_at timestamptz,            -- 홈서버가 엔카를 마지막으로 확인한 시각
  encar int not null default 0,      -- 엔카 판매중
  sale int not null default 0,       -- 홈페이지에 올림
  skip_rent int not null default 0,  -- 일반 판매(월 납입금 없음)
  skip_new int not null default 0,   -- 신차 매물
  dup int not null default 0,        -- 같은 차량번호 중복
  pending int not null default 0,    -- 올릴 차례 기다림
  error int not null default 0,      -- 올리기 실패
  missing int,                       -- 올렸는데 홈페이지에 판매중으로 안 보임 (확인 못 했으면 비어 있음)
  sold_total int not null default 0, -- 판매완료 누적
  missing_ids text[] not null default '{}',
  pending_ids text[] not null default '{}',
  error_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.sync_report enable row level security;
revoke all on public.sync_report from anon;
grant select on public.sync_report to authenticated;
drop policy if exists "sync_report: used perm read" on public.sync_report;
create policy "sync_report: used perm read" on public.sync_report for select to authenticated using (public.has_perm('used'));

-- SK 즉시출고(신차) 연동 점검: 홈페이지 서버가 SK 목록을 맞출 때마다(6시간) 한 줄로 저장
create table if not exists public.sk_report (
  id int primary key default 1 check (id = 1),
  checked_at timestamptz,
  sk_total int not null default 0,     -- SK 다이렉트 빠른배송 목록
  shown int not null default 0,        -- 홈페이지 신차·즉시출고에 보이는 SK 차
  added int not null default 0,        -- 이번에 새로 들어온 차
  hidden int not null default 0,       -- 이번에 SK에서 사라져 숨긴 차
  held int not null default 0,         -- 한꺼번에 너무 많이 사라져 숨기지 않고 보류한 차
  no_photo int not null default 0,     -- 사진 없는 차
  admin_deleted int not null default 0,-- 관리자 화면에서 삭제한 SK 차 (SK 목록엔 있음)
  missing int not null default 0,      -- SK 목록에 있는데 홈페이지에 안 보이는 차 (삭제 제외)
  missing_ids text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.sk_report enable row level security;
revoke all on public.sk_report from anon;
grant select on public.sk_report to authenticated;
drop policy if exists "sk_report: cars perm read" on public.sk_report;
create policy "sk_report: cars perm read" on public.sk_report for select to authenticated using (public.has_perm('cars'));
