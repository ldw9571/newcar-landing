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
  privacyName: '조호정',            // 개인정보 보호책임자 (관리자 > 사이트 정보에 넣으면 그 값이 우선)
  privacyEmail: 'rentjcar@naver.com',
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

// ---------- 개발 사이트 (dev--newcar-landing.netlify.app) ----------
// 개발 주소에서는 개발용 Supabase를 씀 → 운영 DB에는 손이 닿지 않음
// 개발용 값이 비어 있으면 예시 데이터로만 보여주는 "미리보기 모드"가 됨 (역시 운영 DB 안 씀)
(function () {
  var DEV = {
    supabaseUrl: 'https://jurxuckjdjbkgmjzgmil.supabase.co',      // 개발용 Supabase Project URL (newcar-dev)
    supabaseAnonKey: 'sb_publishable_rSwwlze6JfiFWHq07SawFQ_-Q8Iiaiy'   // 개발용 publishable key
  };
  var h = location.hostname;
  if (!/^dev--/.test(h)) return;
  window.SITE_CONFIG.supabaseUrl = DEV.supabaseUrl;
  window.SITE_CONFIG.supabaseAnonKey = DEV.supabaseAnonKey;
  window.SITE_CONFIG.isDev = true;
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.createElement('div');
    b.textContent = DEV.supabaseUrl ? '개발용 사이트 · 운영과 별개' : '개발용 사이트 · 미리보기 데이터';
    b.setAttribute('style', 'position:fixed;left:12px;bottom:12px;z-index:99999;padding:6px 12px;border-radius:999px;background:#111;color:#FFD400;font:700 12px/1.2 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3);pointer-events:none');
    document.body.appendChild(b);
  });
})();

