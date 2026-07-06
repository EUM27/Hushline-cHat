# Hushline Chat

멀티 에이전트 턴 엔진 기반의 롤플레잉/비주얼노벨 채팅 앱. 디렉터·캐릭터·내레이터
LLM이 협업해 시나리오 팩(밀실 미스터리, 학교 기담, 셰어하우스 로맨스 등)을
진행합니다.

## 구성

pnpm 워크스페이스 모노레포입니다.

| 패키지 | 설명 |
|---|---|
| `packages/client` | React 19 + Vite 7 + Tailwind 4 프런트엔드 |
| `packages/server` | Hono + Zod API 서버 (로컬은 Bun, 배포는 Vercel Functions) |
| `packages/shared` | 클라이언트/서버 공용 타입·엔진 정의 |

- v1 엔진: `/api/sessions/*` (`packages/server/src/engine/turn-engine.ts`)
- v2 엔진: `/api/v2/*` (`packages/server/src/engine-v2/` — 디렉터, 캐릭터,
  바운더리 게이트, 케이스 상태 관리)
- 시나리오 팩: `packages/server/scenarios/`

## 요구 사항

- Node.js 22 이상 + corepack (`corepack enable`으로 pnpm 10 사용)
- [Bun](https://bun.sh) 1.3 이상 — 로컬 API 서버 실행(`bun --watch`)과
  테스트(`bun test`), SQLite 스토어(`bun:sqlite`)에 필요

## 시작하기

```bash
corepack pnpm install
corepack pnpm dev        # API 서버 + Vite 개발 서버 동시 실행 (포트 자동 선택)
```

- 클라이언트: http://localhost:4187 (사용 중이면 자동으로 다음 포트)
- API 서버: http://localhost:7871

Windows에서는 `start.cmd`를 사용해도 됩니다.

### 검사와 테스트

```bash
corepack pnpm check      # 전체 패키지 tsc --noEmit
corepack pnpm test       # 서버 테스트 (bun test)
```

## 환경변수

`.env.example`을 참고하세요. 주요 변수:

| 변수 | 용도 | 기본값 |
|---|---|---|
| `PORT` | 로컬 API 서버 포트 | `7871` |
| `HUSHLINE_DB_PATH` | 로컬 SQLite 경로 | `packages/server/data/hushline.db` |
| `HUSHLINE_REDIS_REST_URL` / `_TOKEN` | 서버리스 배포용 세션 스토어 (Upstash REST 호환) | 미설정 시 인메모리 |
| `HUSHLINE_SESSION_TTL_SECONDS` | Redis 세션 만료(초), `0`이면 무제한 | `2592000` (30일) |
| `HUSHLINE_OPENAI_OAUTH_*` | ChatGPT OAuth(로컬 전용) 설정 | `.env.example` 참고 |

LLM provider(NanoGPT, OpenRouter, OpenAI, ChatGPT) API 키는 서버 환경변수가
아니라 앱 화면의 연결 패널에서 입력합니다.

## 배포 (Vercel)

- 루트 `vercel.json`이 빌드를 정의합니다: 클라이언트를 정적 빌드하고,
  `/api/*` 요청은 단일 함수 `api/index.ts` →
  `packages/server/src/vercel-app.ts`로 라우팅합니다.
- **세션 유지**: 서버리스 인스턴스는 메모리를 공유하지 않으므로, Vercel
  프로젝트에 Upstash Redis(또는 REST 호환 Redis)를 연결하고
  `HUSHLINE_REDIS_REST_URL`/`HUSHLINE_REDIS_REST_TOKEN`을 설정해야 세션이
  유지됩니다. Upstash·Vercel KV 마켓플레이스 통합이 주입하는
  `UPSTASH_REDIS_REST_URL`/`KV_REST_API_URL` 계열 변수도 자동 인식합니다.
  미설정 시 인메모리로 폴백하며 콜드 스타트마다 세션이 사라집니다.
- 시나리오 팩은 `vercel.json`의 `includeFiles`로 함수에 포함됩니다.

## 저장소 관리 규칙

- `프리셋/`, 루트의 스크린샷 PNG, `.goalbuddy-board/` 등 대용량 로컬 참고
  파일은 커밋하지 않습니다(`.gitignore` 참조).
- 설계 문서: `design-system.md`, `.kiro/specs/`(기획·설계 스펙), `docs/`
