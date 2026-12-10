# DotWay 배포 등록 체크리스트

로컬/Mock 검증은 완료됐고, 아래는 **계정 소유자가 마지막에 등록해야 하는 항목**입니다.
키는 GitHub Actions Secrets에만 넣고, 프론트 빌드 env(`PUBLIC_*` 등)에는 절대 주입하지 않습니다.

## 1. GitHub 저장소

```bash
gh repo create dotway --source=. --push   # 공개 여부는 취향대로 --public/--private 선택, 또는 웹에서 빈 repo 생성 후 remote 추가
```

- 기본 브랜치: `main` (워크플로가 `main` 기준)
- 첫 push 시 `CI`는 통과해야 하고, `Deploy`는 아래 Secrets 등록 전까지
  preflight 단계에서 의도적으로 실패합니다 (배포 차단이 정상 동작).

## 2. GitHub Actions Secrets (Settings → Secrets and variables → Actions)

| Secret | 발급처 | 용도 / 권한 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare 대시보드 → My Profile → API Tokens | Pages 배포(`Pages: Edit`, Account 리소스). KV 미러까지 쓰려면 해당 Namespace에 대한 `Workers KV Storage: Edit` 추가 |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 대시보드 우측 계정 정보 | Pages 프로젝트가 속한 계정 ID |
| `FRED_API_KEY` | https://fred.stlouisfed.org/docs/api/fred/ (무료 키 신청) | FRED 금리·지수 수집. 없으면 `fallback_cached` 스냅샷으로 동작 |
| `PROVIDER_A_API_KEY` | Google AI Studio (Gemini) | 1차 AI 제공자. 없으면 해당 제공자 스킵 |
| `PROVIDER_B_API_KEY` | OpenAI 플랫폼 | 2차 AI 제공자. 없으면 해당 제공자 스킵 |

- (선택) Repository variable `CF_KV_NAMESPACE_ID`: KV 미러를 켤 때만 설정.
  KV는 정적 빌드의 원본이 아니라 미러이며, 없어도 사이트는 JSON 스냅샷으로 정상 동작합니다.

## 3. Cloudflare Pages + 도메인

1. Pages 프로젝트 생성: 이름 `dotway` (기본 주소 `dotway.pages.dev`)
   - 이 프로젝트가 없어도 `deploy.yml`의 wrangler 명령이 실패하므로 먼저 만듭니다.
2. Custom Domains → `dotway.yunyun.page` 등록
   - Pages 커스텀 도메인 연결 시 DNS 레코드가 자동 생성됩니다. 수동 CNAME(`dotway → dotway.pages.dev`, Proxied)을 별도 만들면 중복 충돌이 생길 수 있으니, 자동 생성된 레코드만 남깁니다.
3. Zone `yunyun.page` SSL/TLS → `Full (Strict)`, Always Use HTTPS on.

## 4. 첫 실행 확인 순서

1. Secrets 등록 후 GitHub에서 `Deploy DotWay to Cloudflare Pages` → **Run workflow** 수동 실행
2. https://dotway.yunyun.page 접속: 영어 홈 타이틀/판정/매수표가 JS 없이도 보이는지 확인
3. `/ko/` 접속: `lang="ko"`, hreflang 3종, 한국어 FAQ 확인
4. Actions `Sync macro data & AI brief (6h)` → **Run workflow**
   - 키가 있으면 FRED `live` + AI 모델 태그(`providerA:primary` 등)가 스냅샷/브리프에 기록됨
   - 키가 없어도 `fallback_cached` + `rule_fallback`으로 커밋되고 재배포까지 진행됨
5. 이후 6시간 크론(`0 */6 * * *`)이 자동 커밋 + 같은 워크플로 내 재배포를 수행

## 5. 참고: 왜 동기화 워크플로가 직접 배포하나

`GITHUB_TOKEN`으로 push한 커밋은 다른 워크플로를 트리거하지 않으므로,
`sync-6h-data.yml`이 커밋 후 테스트→빌드→`wrangler pages deploy`를 같은 잡에서 수행합니다.
(별도 PAT를 쓰지 않기 위한 설계)
