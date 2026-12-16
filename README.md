# 신차 장기렌트 홈페이지 (차찾남)

특판 신차를 보여주고, 상담 신청이 들어오면 **문자로 알림**을 보내는 홈페이지입니다.
관리자 화면에서 차량 등록(메인 배너 최대 5대), 상담 목록 확인, 문자 설정, 사이트 테마(블루 / 모노 / 다크)와 맨 위 실적 숫자를 관리합니다.

| 화면 | 주소 |
|---|---|
| 고객 홈페이지 | `/` |
| 관리자 | `/admin` |
| 개인정보처리방침 | `/privacy.html` (내용 채워야 함) |

구성: **Netlify**(홈페이지 + 문자 발송 함수) · **Supabase**(차량·상담 저장, 관리자 로그인, 차량 사진) · **솔라피**(문자)

> `public/js/config.js`의 Supabase 값이 비어 있으면 **미리보기 모드**로 동작합니다. 예시 차량으로 화면이 다 보이고, 상담 신청과 관리자 저장은 실제로 저장되지 않습니다.

---

## 처음 설정 (한 번만, 약 30분)

### 1. Supabase (PC 브라우저)
1. https://supabase.com 가입 → **New project** (Region: Northeast Asia (Seoul)).
2. 왼쪽 **SQL Editor** → `supabase/schema.sql` 내용을 전부 붙여넣고 **Run**.
   - 예전에 schema.sql을 실행한 프로젝트는 `supabase/002_theme3_stats.sql`(테마 3종 + 실적 숫자), `supabase/003_videos.sql`(방송 영상 관리), `supabase/004_video_slides.sql`(큰 영상 여러 개 슬라이드), `supabase/005_theme5.sql`(테마 5종), `supabase/006_roles_siteinfo.sql`(개발자·판매관리자 등급, 사이트 정보), `supabase/007_permissions.sql`(메뉴별 권한), `supabase/008_abuse_alert.sql`(악용 방지 알림), `supabase/009_pages_used.sql`(여러 페이지·중고렌트), `supabase/010_storage_usage.sql`(목록용 사진·용량 확인), `supabase/011_theme_red.sql`(SK 레드 테마)도 순서대로 한 번씩 실행하세요.
   - 테이블, 보안 규칙, 차량 사진 저장소, 예시 차량 3대가 만들어집니다.
3. **Authentication → Users → Add user**로 관리자 계정을 만듭니다 (형 이메일 + 비밀번호, "Auto Confirm" 체크).
4. 다시 **SQL Editor**에서 아래를 실행해 관리자로 등록합니다 (이메일만 바꾸기):
   ```sql
   insert into public.admins (user_id, memo)
   select id, '호정' from auth.users where email = '형이메일@example.com';
   ```
   태근 형도 같은 방법으로 계정을 만들고 등록하면 됩니다.
5. **Authentication → Sign In / Providers**에서 "Allow new users to sign up"을 **끕니다** (아무나 가입 못 하게).
6. **Project Settings → API**에서 아래 세 값을 메모합니다.
   - Project URL
   - `anon` `public` key → 홈페이지에 넣는 공개용 키
   - `service_role` key → **비밀 키**. Netlify 환경변수에만 넣고 다른 곳에 절대 붙여넣지 마세요.

### 2. config.js 채우기 (이 저장소)
`public/js/config.js`에서 `supabaseUrl`, `supabaseAnonKey`, 대표번호, 사업자 정보를 채워서 커밋합니다.
(anon key 또는 새 Publishable key(sb_publishable_…)는 공개되어도 되는 키입니다. 데이터는 보안 규칙으로 보호됩니다.)

### 3. 솔라피 (형 명의로)
1. https://solapi.com 가입 → **발신번호 등록** (형 휴대폰 번호, 휴대폰 인증).
2. **API Key 관리**에서 API Key / API Secret 발급.
3. **자동충전은 끄고** 1만 원 정도만 충전합니다. 장난 신청이 와도 충전한 금액 이상은 나가지 않습니다.
   - 짧은 문자(SMS) 18원 + 부가세, 긴 문자(LMS) 45원 + 부가세 (2026-12 기준)

### 4. Netlify
1. https://app.netlify.com → **Add new site → Import an existing project → GitHub** → 이 저장소 선택.
   - Build command: 비워 둠 / Publish directory: `public` (netlify.toml에 이미 적혀 있음)
2. **Site configuration → Environment variables**에 추가:

   | 이름 | 값 |
   |---|---|
   | `SUPABASE_URL` | Supabase Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase Secret key `sb_secret_…` (또는 예전 service_role key) — 비밀 |
   | `SOLAPI_API_KEY` | 솔라피 API Key |
   | `SOLAPI_API_SECRET` | 솔라피 API Secret (비밀) |
   | `SOLAPI_SENDER` | 솔라피에 등록한 발신번호 (예: 01012345678) |
   | `IP_HASH_SALT` | 아무 긴 문자열 (예: 키보드로 막 친 30자) |

3. **Deploys → Trigger deploy**로 다시 배포.
4. 도메인 연결: **Domain management**에서 구매한 도메인 연결 (네이버 광고 검수 전에 필요).

### 5. 첫 확인
1. `/admin`에 로그인 → **문자 설정**에서 받는 번호(형, 태근 형)를 넣고 저장.
2. 고객 화면에서 본인 번호로 상담 신청 → 문자가 오는지, 관리자 **상담 목록**에 쌓이는지 확인.
3. **차량 관리**에서 예시 차량을 실제 차량·사진(배경 없는 PNG 추천)으로 바꾸고, **사이트 디자인**에서 테마와 실적 숫자를 정합니다.

---

## 문자 악용 방지 (관리자 → 문자 설정에서 숫자 변경 가능)
- 받는 번호와 솔라피 키는 서버에만 있어서, 남이 이 계정으로 다른 사람에게 문자를 보낼 수 없습니다.
- 모든 신청은 **먼저 저장**하고 문자를 보냅니다. 문자를 건너뛰어도 상담 목록에는 남습니다.
- 같은 연락처는 24시간에 문자 1번 / 같은 IP는 1시간에 3건까지 / 하루 문자 상한 30건.
- 봇 차단: 사람 눈에 안 보이는 칸이 채워졌거나, 페이지를 연 지 3초 안에 제출하면 무시.
- 그래도 공격이 계속되면 Cloudflare Turnstile(무료 봇 확인)을 추가하면 됩니다.

## 상담 신청 상태 (관리자 상담 목록의 "문자 알림")
| 표시 | 뜻 |
|---|---|
| 발송됨 | 문자를 보냄 |
| 생략 (같은 번호 중복) | 정해진 시간 안에 같은 번호가 또 신청함 |
| 생략 (하루 상한) | 오늘 문자 상한을 넘음 |
| 차단 (같은 IP 과다) | 같은 접속 주소에서 너무 많이 신청함 → 고객 화면에 "잠시 후 다시" 안내 |
| 알림 꺼짐 | 문자 알림을 꺼 두었거나 받는 번호가 없음 |
| 발송 실패 | 솔라피 오류 (잔액 부족 등) — 표시에 마우스를 올리면 이유가 보임 |

## 파일 구조
```
public/            홈페이지 (Netlify가 그대로 공개)
  index.html       고객 화면 (DARK / BRIGHT 테마 공통)
  css/site.css     디자인 — 테마 색은 맨 위 변수만 바꾸면 됨
  js/config.js     Supabase 공개 정보, 대표번호, 사업자 정보, 유튜브 영상 ID
  js/site.js       차량 불러오기, 상세 팝업, 상담 신청
  admin/           관리자 화면
  privacy.html     개인정보처리방침 (초안)
netlify/functions/submit-lead.mjs   상담 신청 받기 + 문자 발송 (/api/lead)
netlify/lib/       위 함수의 처리 로직
supabase/schema.sql                 DB 구조와 보안 규칙
tests/             처리 로직 테스트 (npm test)
```

## 2차 예정
- 상담 상태 관리(신규 → 상담중 → 계약 → 출고/취소), 담당자·메모
- 월별 계약 집계 (상태를 "계약"으로 바꾼 건을 자동으로 셈)
- 솔라피 잔액 표시
