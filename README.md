# Sappho

**말하지 않으면 아파요.**

Sappho는 두 사람이 말과 그림을 주고받는 메신저예요. 그림 편지는 한 번에 열리지 않고 세 번에 나눠서 건네져요.

1. **맥락**: 제목, 그리고 그림을 그리게 된 이야기
2. **말**: 그림의 모양과 느낌을 옮긴 글. 보내는 사람이 속마음을 털어놓으면, Claude가 그 속마음을 해석의 열쇠로 삼아 완곡한 초안을 써 줘요. 속마음 원문은 받는 사람에게 가지 않고 어디에도 저장되지 않아요.
3. **그림**: 똑바로 보면 보이지 않고 곁눈으로만 보여요. 카메라로 눈의 방향을 읽거나, 손가락이 시선을 대신해요.

카카오톡처럼 아이디로 친구를 추가하고, 새 편지가 오면 폰에 알림이 와요. 상대가 편지를 몇 단계까지 열었는지도 보여요.

---

## 구성

| 부분 | 맡는 곳 |
|---|---|
| 화면 (`index.html`, `app.js`, `viewer.js`) | GitHub Pages |
| 로그인, 친구, 메시지, 그림 저장 | Supabase (무료 요금제) |
| 푸시 알림 (`supabase/functions/notify`) | Supabase Edge Function + Web Push |
| AI 초안 (`supabase/functions/draft`) | Supabase Edge Function → Anthropic API |

비밀 키(Supabase service role, VAPID private key, Anthropic API 키)는 모두 Supabase 서버 쪽 비밀값에만 들어가요. GitHub에 올라가는 `config.js`에는 공개되어도 되는 값만 넣어요.

---

## 설치 순서

### 1. Supabase 프로젝트 만들기
1. [supabase.com](https://supabase.com)에서 가입하고 **New project**를 만들어요. 지역은 `Northeast Asia (Seoul)`이 가까워요.
2. 왼쪽 **SQL Editor**를 열고 `supabase/migrations/0001_init.sql` 내용 전체를 붙여 넣은 뒤 **Run**을 눌러요.
   테이블, 보안 규칙, 그림 저장소(`letters`), 실시간 설정이 한 번에 만들어져요.

### 2. 로그인 설정
1. **Authentication → Sign In / Providers**에서 Email이 켜져 있는지 확인해요.
2. **Authentication → Emails → Magic Link** 템플릿 본문에 아래 한 줄을 추가해요. 앱에서 숫자 코드로 로그인할 수 있게 해 줘요. 아이폰 홈 화면 앱에서는 메일 링크보다 코드가 잘 돼요.
   ```
   <p>로그인 코드: <b>{{ .Token }}</b></p>
   ```
3. **Authentication → URL Configuration**에서
   - Site URL: `https://<GitHub아이디>.github.io/<저장소이름>/`
   - Redirect URLs에도 같은 주소를 추가해요.

> Supabase 기본 메일은 한 시간에 보낼 수 있는 수가 아주 적어요. 두 사람이 쓰기엔 충분하지만, 메일이 안 오면 잠시 기다리거나 **Authentication → Emails → SMTP Settings**에서 다른 메일 서비스를 연결하세요.

### 3. 알림용 VAPID 키 만들기
컴퓨터 터미널에서:
```bash
npx web-push generate-vapid-keys
```
Public Key와 Private Key 두 줄이 나와요. Public은 `config.js`에, Private은 4단계의 서버 비밀값에 넣어요.

### 4. 서버 함수 올리기
[Supabase CLI](https://supabase.com/docs/guides/cli)를 설치한 뒤 이 저장소 폴더에서:
```bash
supabase login
supabase link --project-ref <프로젝트ID>   # 대시보드 주소 supabase.com/dashboard/project/<프로젝트ID>

supabase secrets set \
  VAPID_PUBLIC_KEY=<3단계 Public Key> \
  VAPID_PRIVATE_KEY=<3단계 Private Key> \
  VAPID_SUBJECT=mailto:<내 이메일> \
  ANTHROPIC_API_KEY=<console.anthropic.com에서 만든 키> \
  DRAFT_ALLOWED_EMAILS=<내 이메일>,<상대 이메일>

supabase functions deploy notify
supabase functions deploy draft
```
- `DRAFT_ALLOWED_EMAILS`에 적은 사람만 AI 초안을 쓸 수 있어요. 내 API 키를 모르는 사람이 쓰지 못하게 막는 장치예요. 비워 두면 가입한 누구나 쓸 수 있으니 꼭 채워 두세요.
- AI 모델은 기본으로 `claude-sonnet-5-5`를 써요. 바꾸려면 `ANTHROPIC_MODEL` 비밀값을 추가해요.
- CLI가 어렵다면 대시보드 **Edge Functions → Deploy a new function → Via Editor**에서 `notify`, `draft` 이름으로 각 `index.ts`를 붙여 넣고, **Edge Functions → Secrets**에 위 값들을 넣어도 돼요.

### 5. `config.js` 채우기
**Project Settings → API**(또는 Data API)에서 Project URL과 `anon` `public` 키를 복사해서:
```js
export const SUPABASE_URL = 'https://xxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJ...';
export const VAPID_PUBLIC_KEY = 'BP...';
```

### 6. GitHub Pages 켜기
저장소 **Settings → Pages → Build and deployment**에서 Source를 `Deploy from a branch`, Branch를 `main` / `/ (root)`로 두고 저장해요. 1~2분 뒤 `https://<GitHub아이디>.github.io/<저장소이름>/`에서 열려요.

### 7. 폰에 설치하고 알림 켜기
- **아이폰 (iOS 16.4 이상)**: Safari로 주소를 열고 공유 버튼 → **홈 화면에 추가**. 반드시 홈 화면의 Sappho 아이콘으로 열어서 로그인하고, **내 정보 → 알림 켜기**를 눌러요. Safari 탭에서는 알림을 켤 수 없어요.
- **안드로이드**: Chrome으로 열고 메뉴 → **앱 설치** 또는 **홈 화면에 추가**. 그다음 알림 켜기.
- **컴퓨터**: Chrome, Edge 주소창의 설치 아이콘으로 앱처럼 설치할 수 있어요.

---

## 쓰는 법
1. 처음 로그인하면 내 아이디(예: `@sappho_01`)를 정해요.
2. 오른쪽 위 사람 모양 버튼으로 상대 아이디를 넣어 친구 요청을 보내요. 상대가 받아 주면 대화방이 열려요.
3. 대화방 왼쪽 아래 봉투 버튼으로 그림 편지를 써요. 맥락 → 속마음과 말 → 미리보기 순서예요.
4. 받은 사람은 봉투를 눌러 맥락, 말, 그림 순으로 열어요. 보낸 사람은 상대가 어디까지 열었는지 볼 수 있어요.

## 알아 둘 것
- 친구 요청은 상대가 받아 줘야 이어져요. 모르는 사람은 아이디를 알아도 메시지를 보낼 수 없어요.
- 그림은 비공개 저장소에 두 사람만 열 수 있게 저장돼요. 대화방의 **지우기**를 누르면 그림 파일도 함께 지워져요.
- 카메라 영상은 기기 안에서만 눈의 방향을 읽는 데 쓰이고 어디로도 보내지 않아요.
- AI 초안을 쓸 때마다 Anthropic API 요금이 내 계정에 청구돼요. 편지 한 통에 보통 몇 원에서 몇십 원 수준이에요.
