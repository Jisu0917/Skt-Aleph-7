# 공부결 · 개인 학습 다이어리

[GitHub Pages](https://jisu0917.github.io/Skt-Aleph-7/) · [기준 T06](https://github.com/Jisu0917/Skt-Aleph-6/commit/e7f31aeb99ddaffc6b1754b7ed73ab9a4390c76d) · [T06 결과물](https://jisu0917.github.io/Skt-Aleph-6/)

학습 계획과 실제 공부 시간을 연결해 주간 회고와 5일 관찰을 기록한다. 계정과 자료는 T06과 다른 Supabase 프로젝트에 저장한다. 회원가입 후 로그인해 첫 계획을 만들거나 상단에서 T06 JSON을 선택한다. 모의 계획은 제외하며 첫 가입자에게 자료를 자동 배정하지 않는다. 이관 전에 원본과 계정을 확인한다.

## 인증과 저장

- GitHub Pages 정적 내보내기와 Supabase Auth, @supabase/supabase-js 2.121.0, PostgreSQL을 사용한다. 서비스가 bcrypt와 솔트를 관리한다. 로그인 화면에서 이메일 대신 아이디를 입력한다. Edge Function이 외부로 메일을 보내지 않는 내부 식별자를 만든다. 실제 이메일로 복구할 수 없으므로 비밀번호 관리자에 안전하게 저장한다.
- app/auth.tsx에서 가입·로그인·로그아웃과 계정 관리를 제공한다. lib/diary.ts의 Auth 클라이언트는 메모리에만 인증을 보관한다. 새로고침하면 재로그인이 필요하다. 앱 세션은 최대 8시간이고 테스트에서 액세스 토큰의 발급 수명은 3600초였다.
- supabase/functions/study-account/index.ts는 회원가입, 현재 사용자 목록, 재인증 후 비밀번호 변경과 탈퇴를 담당한다. 공개 가입을 위해 게이트웨이 JWT 검사는 끄고, 개인 자료는 사용자 토큰을 전달한 RPC 안에서 검증한다. 계정 변경·삭제에는 현재 비밀번호를 다시 확인한다. 관리자 키는 Edge 런타임에서만 읽는다.
- supabase/migrations의 SQL은 study7.active_session, 비밀번호 변경 시각, RLS와 소유자 복합 외래키를 적용한다. 만료·폐기 세션은 401, 다른 소유자의 단건은 404다. study7_diary는 호출자 권한으로 실행한다. 임의 주소·헤더·본문으로 소유자를 바꿀 수 없다.
- app/observe.tsx와 lib/observe.mjs는 서울 날짜별 완료한 고유 할 일을 보여 준다. 관찰 시작 이후 한 계획에서 완료하고 마감한 자료만 포함한다. 2일차 뒤 규칙 한 개를 변경한다. ALEPH 과정 기록은 별도로 남겨야 한다. 미기록을 0으로 채우지 않는다. 5일 합계와 평균은 5일차 뒤에 표시한다.

## 로컬과 배포

1. Node 24 이상에서 npm ci를 실행한다. 빈 전용 Supabase에서 7번 마이그레이션을 적용하고 study-account 함수를 배포한다. tests/legacy 안의 공개 SQL은 메모리 회귀 시험 전용이며 실서비스에 실행하지 않는다.
2. .env.example을 .env.local로 복사하고 SUPABASE_URL과 SUPABASE_PUBLISHABLE_KEY를 채운다. 비밀키는 입력하지 않는다. npm run dev로 실행한다.
3. npm test는 6번 계산·SQL 회귀와 7번 관찰 SQL을 메모리에서 검사한다. npm run db:check는 6번 기준 계약을 확인한다. npm run test:live -- --confirm-test-users는 전용 프로젝트에 임시 계정 두 개를 등록하고 권한·세션·계정 삭제를 검사한다. npm run test:ui -- --confirm-test-users는 게시된 사이트에서 임시 계정으로 모의 자료 이관과 일차 마감을 검사한다. Windows에서는 Edge, 다른 환경에서는 Playwright Chromium이 필요하다. 두 검사 모두 시험 계정만 정리한다.
4. GitHub Actions 변수에 같은 공개 설정 두 개를 등록하고 Pages 원본을 Actions로 정한다. main의 전체 이력에서 T06 커밋 포함 여부를 검사하고 npm run build:pages 결과 out만 게시한다. 경로가 바뀌면 next.config.mjs와 scripts/pages.mjs의 저장소 경로를 함께 수정한다.

## 남은 한계

MFA와 분실 비밀번호 복구는 없다. 아이디는 공개될 수 있는 별칭만 쓴다. 회원가입 횟수 제한만으로 자동화된 가입을 완전히 막을 수 없다. 내려받은 JSON은 암호화되지 않으므로 외부에 공개하지 않는다. T06의 과거 공개본은 별도로 남는다.
