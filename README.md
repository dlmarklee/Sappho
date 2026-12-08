# Sappho

**말하지 않으면 아파요.**

Sappho는 두 사람이 말과 그림을 주고받는 메신저예요. 그림 편지는 한 번에 열리지 않고 세 번에 나눠서 건네져요.

1. **맥락**: 제목, 그리고 그림을 그리게 된 이야기
2. **작품 설명**: 그림이 어떻게 생겼는지, 그리고 그 생김새가 무엇을 뜻하는지. 보내는 사람이 속마음을 털어놓으면, Claude가 그 속마음을 해석의 열쇠로 삼아 완곡한 초안을 써 줘요. 속마음 원문은 받는 사람에게 가지 않고 어디에도 저장되지 않아요.
3. **그림**: 똑바로 보면 보이지 않고 곁눈으로만 보여요. 카메라로 눈의 방향을 읽거나, 손가락이 시선을 대신해요. 보내는 사람이 **닳는 편지**로 보내면, 받는 사람이 똑바로 보려 할수록 그 자리부터 그림이 지워지고 다시 돌아오지 않아요.

카카오톡처럼 아이디로 친구를 추가하고, 새 편지가 오면 폰에 알림이 와요. 상대가 편지를 몇 단계까지 열었는지도 보여요. 친구가 없어도 **나와의 채팅**에서 나에게 말과 그림 편지를 남길 수 있어요.

---

## 작품 설명

### 문제
이 세상에는 언어만으로 소통하기 어려운 관계가 매우 많습니다. 개인의 가치관과 생각, 정체성에서 시작해 어떤 관계 안에서든, 언어가 아닌 다른 수단으로 표현해야만 정확히 전달되는 것들이 있습니다. 이런 것들은 언어로 옮기기 어려워서, 표현하는 과정에서 상대에게 상처를 주거나 갈등을 불러일으키곤 합니다.

이런 갈등이 필요할 때도 있지만, 성소수자나 여성, 장애인처럼 자기 경험을 말할 언어를 갖지 못한 우리 사회의 소수자들에게는 너무나 큰 부담이 되기도 합니다. 사회가 인정하지 않는 형태의 관계나 아직 이름을 얻지 못한 새로운 관계 또한 이런 언어의 한계 때문에 묵살되고 사라지기 마련입니다.

언어만으로는 표현할 수 없는 것을 표현하는 수단으로 그림과 음악이 오래 쓰여 왔습니다. 하지만 개개인이 자기 맥락에서 그림과 음악을 활용하기는 쉽지 않습니다. 많은 재능과 연습과 시간이 필요하기 때문입니다. 그래서 이런 표현을 쉽고 빠르게 할 수 있는 방법이 필요하다고 생각했습니다.

### 접근
Sappho는 잘 그린 그림을 요구하지 않습니다. 서툰 그림 한 장이 예술의 형식을 갖추도록 돕고, 그 형식이 말을 대신하게 합니다.

- **속마음을 작품 설명으로.** 하고 싶은 말을 직접 쓰는 대신 속마음을 털어놓으면, Claude가 그 속마음을 해석의 열쇠로 삼아 그림에 대한 작품 설명 초안을 씁니다. 날것의 말은 상대에게 닿지 않고 어디에도 저장되지 않습니다. 상대에게는 작품을 해석하는 언어만 건네집니다.
- **한 번에 도착하지 않는 편지.** 편지는 맥락, 설명, 그림의 세 단계로 나뉘어 열립니다. 먼저 그림의 제목과 그림을 그린 맥락, 그리고 그림에 대한 묘사를 구체적으로 인지한 후에 그림을 보게 됩니다.
- **똑바로 보면 보이지 않는 그림.** 그림은 의도적으로 모호하게 보여집니다. 앞에 나와있던 그림에 대한 설명들을 기반으로 수신자는 그림의 구체적인 형상을 다양한 인터렉션들을 통해 얻은 그림의 모호한 힌트들을 바탕으로 주체적으로 머릿속으로 그려나갑니다. 

### 이름
사포는 자신을 떠난 제자에게 시로 말을 건넸습니다. 상대를 바꾸려 하기보다 자기 언어로 표현하는 일, Sappho는 그 태도에서 이름을 가져왔습니다.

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
3. 이어서 `supabase/migrations` 폴더의 나머지 파일도 번호 순서대로 같은 방법으로 실행해요.
   - `0002_grants.sql`: 앱이 표를 쓸 수 있게 허락해요. 빼먹으면 `permission denied for table` 오류가 나요.
   - `0003_damage.sql`: '닳는 편지'(보려 할수록 원본이 지워지는 옵션)를 위한 거예요.
   - `0004_self_chat.sql`: 나와의 채팅에서 나에게 보낼 수 있게 해요. 빼먹으면 나에게 보낼 때 `new row violates row-level security policy for table "messages"` 오류가 나요.
   - `0005_letter_box.sql`: 그림 편지 보관함과 링크로 보내기를 위한 거예요. 가입하지 않은 사람도 링크 하나로 편지를 열 수 있게 해요.
4. `drop`이 들어 있는 파일을 실행하면 "destructive operations" 경고가 떠요. 지우는 건 데이터가 아니라 규칙이고 바로 다시 만들어지니 그대로 실행해도 돼요.

### 2. 로그인 설정
Sappho는 이메일과 비밀번호로 가입해요. 메일을 보내지 않으니 메일 설정이 필요 없어요.
1. **Authentication → Sign In / Providers → Email**을 열어요.
2. **Confirm email**을 꺼요. 그래야 가입하자마자 바로 로그인돼요.
3. 저장해요.

> 비밀번호를 잊으면 메일로 재설정할 수 없어요. 대시보드 **Authentication → Users**에서 그 사람을 지우고 다시 가입하면 돼요(아이디도 다시 정해야 해요).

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
  ANTHROPIC_API_KEY=<console.anthropic.com에서 만든 키>

supabase functions deploy notify --no-verify-jwt
supabase functions deploy draft --no-verify-jwt
supabase functions deploy letter --no-verify-jwt
```
- CLI가 어렵다면 대시보드 **Edge Functions → Deploy a new function → Via Editor**에서 `notify`, `draft`, `letter` 이름으로 각 `index.ts`를 붙여 넣고, **Edge Functions → Secrets**에 위 값들을 넣어도 돼요.
- **세 함수 모두 'Verify JWT with legacy secret'을 꺼 주세요.** 새 방식 키(`sb_publishable_…`)를 쓰는 프로젝트에서는 이게 켜져 있으면 로그인한 사람의 요청도 401로 막혀요. `notify`와 `draft`는 안에서 로그인한 사람인지 직접 확인하고, `letter`는 원래 로그인 없이 링크의 열쇠로만 열리는 함수라 꺼야 동작해요.
- 함수 코드를 고친 뒤에는 Supabase에 **다시 올려야** 반영돼요. GitHub에 올리는 것만으로는 바뀌지 않아요.

**AI 초안 (`draft`)에 대해**
- **누가 쓸 수 있나**: 기본으로는 가입한 누구나 쓸 수 있고, 요금은 내 API 키로 나가요. 정해진 사람만 쓰게 하려면 `DRAFT_ALLOWED_EMAILS` 비밀값에 이메일을 쉼표로 이어 적어요(예: `me@a.com,you@b.com`). 함수를 다시 올릴 필요 없이 바로 적용돼요.
- **요금 안전장치**: console.anthropic.com의 Billing에서 **자동 충전(auto-reload)을 꺼 두면** 충전한 금액이 곧 상한이에요. Settings → Limits에서 한 달 사용 한도도 걸 수 있어요.
- **크레딧이 떨어지면**: 앱에 "토큰이 다 떨어졌어요" 안내가 떠요. 충전하면 다시 쓸 수 있어요.
- **API 키 만료**: 키를 만들 때 만료일이 정해질 수 있어요. 만료되면 새 키를 만들어 `ANTHROPIC_API_KEY` 값만 바꾸면 돼요.
- **모델과 길이**: 기본으로 `claude-sonnet-5-5`를 써요. 바꾸려면 `ANTHROPIC_MODEL` 비밀값을 추가해요. 초안 길이는 `draft/index.ts` 맨 위의 `MAX_TOKENS`(기본 2000)로 정하고, Claude에게도 이 한도를 알려 줘서 그 안에서 글을 끝맺게 해요.

### 5. `config.js` 채우기
**Project Settings → API Keys**에서 **Publishable key**(`sb_publishable_…`)를, **Data API**에서 Project URL을 복사해서 넣어요. 예전 프로젝트라면 `anon` `public` 키를 써도 돼요.
```js
export const SUPABASE_URL = 'https://xxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_...';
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
1. 이메일과 비밀번호로 가입하면 내 아이디(예: `@sappho_01`)를 정해요.
2. 오른쪽 위 사람 모양 버튼으로 상대 아이디를 넣어 친구 요청을 보내요. 상대가 받아 주면 대화방이 열려요.
3. **그림 편지 보관함**(홈 오른쪽 위 서랍 모양 버튼)에서 편지를 만들어 둬요. **맥락**(그림, 제목, 그리게 된 이야기) → **설명**(속마음을 적고 Claude와 초안 쓰기, 작품 설명 고쳐 쓰기) → **그림**(받는 사람이 볼 화면 미리보기, 닳는 편지 선택) 순서예요. 속마음은 보관함에도 저장하지 않아요.
4. 보관함 편지의 **보내기**를 누르고 보낼 곳을 골라요.
   - **친구나 나와의 채팅**: 그 대화방으로 가요. 보내기 전에 이번 편지만 고칠 수 있고, "보관함의 편지도 이렇게 고치기"를 켜면 보관함 편지도 함께 바뀌어요.
   - **링크로 보내기**: 카톡이나 문자로 링크를 보내요. 받는 사람은 가입하지 않고 링크만으로 맥락, 설명, 그림 순서로 열어요. 닳는 편지는 링크로 연 사람이 볼수록 닳아요.
   - 대화방 왼쪽 아래 봉투 버튼으로도 보관함에서 골라 보내거나 새로 쓸 수 있어요.
5. 보낼 때마다 그 순간의 모습이 복사돼서 가요. 보관함 편지를 나중에 고치거나 지워도 이미 보낸 편지는 그대로예요. 보관함 편지를 열면 **보낸 곳**과 상대가 어디까지 열었는지가 보이고, 링크는 **링크 다시 보내기**와 **거두기**를 할 수 있어요. 거둔 링크는 더 이상 열리지 않아요.
6. 홈 화면 대화 맨 위의 **나와의 채팅**에서는 친구 없이 나에게 남길 수 있어요. 읽음 표시와 알림은 없어요. 나에게 보낸 닳는 편지는 내가 봐도 닳지 않아요.

## 알아 둘 것
- 친구 요청은 상대가 받아 줘야 이어져요. 모르는 사람은 아이디를 알아도 메시지를 보낼 수 없어요.
- 그림은 비공개 저장소에 두 사람만 열 수 있게 저장돼요. 대화방의 **지우기**를 누르면 그림 파일도 함께 지워져요.
- 링크는 열쇠를 아는 누구나 열 수 있어요. 받은 사람이 다른 사람에게 넘기면 그 사람도 열 수 있으니, 필요 없어지면 보관함에서 그 링크를 **거두기** 해 주세요. 열쇠는 주소의 `#` 뒤에 있어서 GitHub 서버 기록에는 남지 않아요.
- 카카오톡 안에서 링크를 열면 카메라가 막힐 수 있어요. 그림 화면에 '다른 브라우저로 열기' 버튼이 나오고, 손가락으로 보기는 그대로 돼요.
- 카메라 영상은 기기 안에서만 눈의 방향을 읽는 데 쓰이고 어디로도 보내지 않아요.
- AI 초안을 쓸 때마다 Anthropic API 요금이 내 계정에 청구돼요. 편지 한 통에 보통 몇 원에서 몇십 원 수준이에요.
- AI 초안을 쓸 때 보낸 그림과 속마음은 Anthropic API로 전달돼 초안을 쓰는 데만 쓰이고, Sappho는 속마음을 어디에도 저장하지 않아요.

## 문제가 생기면
| 증상 | 확인할 것 |
|---|---|
| `permission denied for table` | `0002_grants.sql`을 실행했는지 |
| 나에게 보낼 때 `row-level security policy for table "messages"` | `0004_self_chat.sql`을 실행했는지 |
| "초안을 받지 못했어요" | `draft` 함수를 올렸는지, Verify JWT를 껐는지, Secrets에 `ANTHROPIC_API_KEY`가 있는지. 자세한 이유는 **Edge Functions → draft → Logs**에 있어요 |
| "보관함과 링크를 쓰려면 … 0005_letter_box.sql" | `0005_letter_box.sql`을 실행했는지 |
| 링크를 열면 "지금은 편지를 열 수 없어요" | `letter` 함수를 올렸는지, Verify JWT를 껐는지. **Edge Functions → letter → Logs** |
| "이 계정은 AI 초안을 쓸 수 없게 되어 있어요" | `DRAFT_ALLOWED_EMAILS`에 가입한 이메일이 정확히 들어 있는지 |
| 알림이 안 와요 | `notify` 함수의 Verify JWT, 그 기기에서 **내 정보 → 알림 켜기**를 했는지, 폰 설정의 알림 허용 |
| GitHub에 올렸는데 앱이 그대로예요 | 1~2분 뒤 앱을 완전히 껐다 켜기. 그래도 그대로면 `index.html`과 `app.js`의 `?v=` 숫자를 올려요 |
