// 사이트 설정 — Supabase 프로젝트를 만든 뒤 아래 두 값을 채워 넣으세요.
// (anon key는 공개용 키라 페이지에 들어가도 괜찮습니다. service_role 키는 절대 여기에 넣지 마세요.)
// 비워 두면 예시 차량으로 화면만 보여주는 "미리보기 모드"로 동작합니다.
window.SITE_CONFIG = {
  supabaseUrl: 'https://jiwagcuhhhhsykskquem.supabase.co',
  supabaseAnonKey: 'sb_publishable_aWyXTA3PmwiwmT8JdXrDCA_3d5c8qzE',

  loginDomain: 'jungang.local', // 관리자 아이디 로그인용 (아이디@이 주소로 Supabase 계정 생성)
  brand: '중앙센터',
  brandPartner: 'SK렌터카',          // 로고 앞에 "SK렌터카 × 중앙센터"로 표시
  dealerBadge: 'SK렌터카 정식 대리점', // 배너·견적 신청에 작게 강조
  brandSub: 'SK렌터카 정식 대리점',
  phone: '0000-0000',
  company: {
    name: '',
    ceo: '',
    bizNo: '',
    address: '',
    hours: '평일 09:00~18:00'
  },
  videos: {
    shorts: 't0Nz3regnoE',
    live: 'WipGGQcNIBs',
    liveTitle: '[LIVE] 차찾남의 봄맞이 중고차 핫 딜!'
  }
};
