# 개발·운영 운영 방식

- **운영**: 브랜치 `main` → https://newcar-landing.netlify.app (Publish 눌러야 반영, 15크레딧)
- **개발**: 브랜치 `dev` → https://dev--newcar-landing.netlify.app (push하면 자동 반영, 무료)
- 개발 사이트는 개발용 Supabase를 씀 (`public/js/config.js`의 DEV 값, Netlify 환경변수는 Branch deploys 값). 운영 DB 주소·키가 개발 쪽에 없음.
- 데이터: 홈서버가 운영 → 개발 한 방향 복사 (차량·중고렌트·설정 그대로, 상담은 이름·번호 가림, 관리자·문자 설정 제외).

## 요청 하나 처리 순서
1. 개발 DB를 운영과 맞춤 (복사 버튼)
2. `dev`에서 작업 → 개발 주소에서 확인 → 형님 OK
3. `dev`를 `main`에 합침, 태그 `release-YYYY-MM-DD-N`, RELEASES.md 한 줄
4. DB 구조 변경이 있으면 운영 Supabase에 SQL 실행 → Netlify Publish
5. `dev`를 `main`과 똑같이 맞춤
