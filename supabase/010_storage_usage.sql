-- 10단계 변경: 중고렌트 목록용 작은 사진 + 저장 용량 확인 (용량 알림용)
-- 009 다음에 SQL Editor에 붙여넣고 Run (여러 번 실행해도 안전)

alter table public.used_cars add column if not exists thumb text not null default '';  -- 목록용 작은 사진

-- 서버(수집기 연동)만 호출: 보관함별 사용량과 DB 크기(바이트)
create or replace function public.storage_usage()
returns jsonb language sql stable security definer set search_path = public, storage as $$
  select jsonb_build_object(
    'buckets', coalesce((select jsonb_object_agg(bucket_id, bytes) from (
        select bucket_id, sum(coalesce((metadata->>'size')::bigint, 0)) as bytes from storage.objects group by bucket_id) b), '{}'::jsonb),
    'db_bytes', pg_database_size(current_database())
  );
$$;
revoke all on function public.storage_usage() from public, anon, authenticated;
grant execute on function public.storage_usage() to service_role;
