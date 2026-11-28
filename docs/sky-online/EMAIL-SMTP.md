# GONA's Sky Adventure — 가입 인증 메일(SMTP) 설정

Confirm email(가입 메일 인증)은 **항상 켠 상태**로 운영합니다. Supabase 기본 메일은 프로젝트 전체 시간당 2통이라
실제 서비스에는 쓰지 않고, 아래 '자체 SMTP' 로 보냅니다. 비밀번호·API 키는 **Supabase 화면에만** 입력하고 채팅·코드·저장소에 넣지 않습니다.
게임 코드는 메일 서비스와 무관합니다 (Supabase 가 메일을 보냄) → 서비스를 바꿔도 게임은 다시 배포할 필요가 없습니다.

위치: Supabase → 프로젝트 `kzwfxotveadgitfrhyaa` → Authentication → **Emails** → **SMTP Settings** → Enable Custom SMTP

| 항목 | 1단계: Gmail (지금) | 2단계: Resend (이용자 늘면) |
|---|---|---|
| Sender email | 내 Gmail 주소 | `no-reply@<내 도메인>` (Resend 에서 인증한 도메인) |
| Sender name | `GONA's Sky Adventure` | `GONA's Sky Adventure` |
| Host | `smtp.gmail.com` | `smtp.resend.com` |
| Port | `465` | `465` |
| Username | 내 Gmail 주소 | `resend` |
| Password | Google **앱 비밀번호** 16자리 (공백 없이) | Resend API 키 (`re_…`) |
| Minimum interval | 기본값 그대로 | 기본값 그대로 |

그다음 Authentication → **Rate Limits** → "Rate limit for sending emails": Gmail 은 시간당 30 정도, Resend 는 요금제 한도에 맞춰 올림.

Gmail 앱 비밀번호: Google 계정 → 보안 → 2단계 인증 켜기 → 검색창에 '앱 비밀번호' → 이름 `supabase` → 만들기 → 16자리 복사.
- 개인 Gmail 은 하루 발송 한도가 있고 보낸사람이 개인 주소로 보임 → 가족·지인 규모까지.
- Resend 전환: 도메인 1개 필요(DNS 에 Resend 가 알려주는 레코드 추가). 무료 범위·한도는 전환 시점에 Resend 요금 페이지에서 확인.
  위 표의 Resend 칸으로 SMTP 값만 바꾸면 끝. 바꾼 뒤 `tools/sky-online/` 검사 + 실제 주소로 가입 1번 확인.

관련 설정 (이미 적용): Site URL · Redirect URLs = `https://uipcjhj.github.io/GoNa/sky-adventure/`
- 게임은 가입한 페이지로 돌아오도록 `redirect_to` 를 보냄. Redirect URLs 에 없는 주소면 Site URL(정식 게임)로 돌아옴.
- 인증 링크로 돌아오면 자동 로그인 · 처음 여는 브라우저면 닉네임을 만든 뒤 그 모험가에 연결 (`tools/sky-online-redirect-check.cjs`).
