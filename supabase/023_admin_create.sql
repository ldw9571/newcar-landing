-- 23단계: 관리자 화면에서 바로 관리자 계정 만들기 (아이디·비밀번호·이름·메뉴)
-- 운영(newcar-landing)·개발(newcar-dev) 둘 다 실행. 여러 번 실행해도 안전
-- 개발자 계정만 쓸 수 있어요. 이미 있는 아이디면 비밀번호는 그대로 두고 권한·이름만 맞춰요
create or replace function public.admin_create_user(p_email text, p_password text, p_role text, p_memo text, p_perms text[])
returns text language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid; mail text := lower(trim(p_email)); made boolean := false;
begin
  if not public.is_dev() then raise exception '개발자만 관리자를 추가할 수 있어요'; end if;
  if p_role not in ('dev', 'sales') then raise exception '등급이 올바르지 않아요'; end if;
  if mail !~ '^[a-z0-9._-]+@[a-z0-9.-]+$' then raise exception '아이디는 영문 소문자·숫자로 넣어 주세요'; end if;
  select id into uid from auth.users where lower(email) = mail;
  if uid is null then
    if p_password is null or length(p_password) < 8 or p_password !~ '[A-Za-z]' or p_password !~ '[0-9]' then
      raise exception '비밀번호는 8자 이상, 영문과 숫자를 섞어 주세요';
    end if;
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail,
            extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true),
            'email', now(), now(), now());
    made := true;
  end if;
  if uid = auth.uid() and p_role <> 'dev' then raise exception '내 계정의 등급은 바꿀 수 없어요'; end if;
  insert into public.admins (user_id, role, email, memo, perms)
  values (uid, p_role, mail, nullif(trim(p_memo), ''), coalesce(p_perms, '{cars,leads}'))
  on conflict (user_id) do update set role = excluded.role, email = excluded.email,
    memo = coalesce(excluded.memo, public.admins.memo), perms = excluded.perms;
  return case when made then 'created' else 'existing' end;
end $$;
revoke all on function public.admin_create_user(text, text, text, text, text[]) from public, anon;
grant execute on function public.admin_create_user(text, text, text, text, text[]) to authenticated;

-- 상담 목록 [문자 보내기]: 배정한 판매자 휴대폰으로 상담 내용을 문자로 보냄 (전체 상담·배정 권한)
create or replace function public.lead_send_assign(p_lead uuid)
returns text language plpgsql security definer set search_path = public as $$
declare l public.leads; ph text; who text; body text;
begin
  if not (public.is_dev() or public.has_perm('leads_all')) then raise exception '상담 배정 권한이 있어야 보낼 수 있어요'; end if;
  select * into l from public.leads where id = p_lead;
  if l.id is null then raise exception '상담을 찾지 못했어요'; end if;
  if l.assignee_id is null then raise exception '먼저 담당자를 정해 주세요'; end if;
  select regexp_replace(phone, '[^0-9]', '', 'g'), public.staff_name(user_id) into ph, who from public.admins where user_id = l.assignee_id;
  if ph is null or ph !~ '^0[0-9]{8,10}$' then raise exception '%님의 휴대폰 번호가 없어요. 관리자 계정에서 넣어 주세요', coalesce(who, '담당자'); end if;
  body := '[배정] ' || l.name || ' ' || regexp_replace(l.phone, '^(\d{3})(\d{3,4})(\d{4})$', '\1-\2-\3') || ' ' || coalesce(nullif(l.car_name, '상담 후 결정'), '차종 미정')
          || coalesce(' / ' || nullif(left(l.memo, 40), ''), '');
  insert into public.sms_outbox (lead_id, kind, recipients, body) values (null, 'alert', array[ph], left(body, 90));
  return who;
end $$;
revoke all on function public.lead_send_assign(uuid) from public, anon;
grant execute on function public.lead_send_assign(uuid) to authenticated;
