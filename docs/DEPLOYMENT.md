# DotWay 배포 현황 및 등록 체크리스트

> **2026-12-10 기준 적용 완료:** GitHub repo `qqeew1234/dotway` 생성·push,
> Cloudflare Pages 프로젝트 `dotway` 생성, 커스텀 도메인 `dotway.yunyun.page` active,
> DNS CNAME(Proxied) 등록, GitHub Actions 배포 1회 성공 확인.
> `CLOUDFLARE_API_TOKEN`(토큰명 `dotway-github-actions`, Pages Read/Write 스코프)·
> `CLOUDFLARE_ACCOUNT_ID` Secret 등록 완료.
> **남은 항목은 아래 3개 키(FRED/OpenRouter/OpenAI)뿐**입니다. 키는 GitHub Actions
> Secrets에만 넣고, 프론트 빌드 env(`PUBLIC_*` 등)에는 절대 주입하지 않습니다.

## 1. GitHub 저장소 — ✅ 생성 완료 (qqeew1234/dotway, public, 기본 브랜치 main)

```bash
# 이미 완료됨. 재생성/이전 시에만 사용:
gh repo create dotway --source=. --push
```

- 기본 브랜치: `main` (워크플로가 `main` 기준)
- 첫 push 시 `CI`는 통과해야 하고, `Deploy`는 아래 Secrets 등록 전까지
  preflight 단계에서 의도적으로 실패합니다 (배포 차단이 정상 동작).

## 2. GitHub Actions Secrets (Settings → Secrets and variables → Actions)

| Secret | 상태 | 발급처 / 용도 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | ✅ 등록 완료 (토큰 `dotway-github-actions`, Pages Read/Write) | Actions 배포 전용. 회전 시 Cloudflare에서 토큰 재발급 후 `gh secret set CLOUDFLARE_API_TOKEN` |
| `CLOUDFLARE_ACCOUNT_ID` | ✅ 등록 완료 | Pages 프로젝트 계정 ID |
| `FRED_API_KEY` | ⏳ 등록 필요 | https://fred.stlouisfed.org/docs/api/fred/ (무료). 없으면 `fallback_cached`로 동작 |
| `OPENROUTER_API_KEY` | ⏳ 등록 필요 | OpenRouter (https://openrouter.ai). Provider A 폴백 체인: `meta/muse-ember-1.1:free` → `nvidia/nemotron-3-ultra-550b-a55b:free` → `nvidia/nemotron-3.5-super-vl:free` → `openrouter/free`. 별칭 `PROVIDER_A_API_KEY`도 동일하게 인식 |
| `PROVIDER_B_API_KEY` | ⏳ 등록 필요 | OpenAI 플랫폼 (Provider B). 없으면 해당 폴백 단계 스킵 |

남은 3개 등록 명령 (값은 본인 키로 교체):

```bash
gh secret set FRED_API_KEY        --repo qqeew1234/dotway
gh secret set OPENROUTER_API_KEY  --repo qqeew1234/dotway
gh secret set PROVIDER_B_API_KEY  --repo qqeew1234/dotway
```

- (선택) Repository variable `CF_KV_NAMESPACE_ID`: KV 미러를 켤 때만 설정.
  KV는 정적 빌드의 원본이 아니라 미러이며, 없어도 사이트는 JSON 스냅샷으로 정상 동작합니다.

## 3. Cloudflare Pages + 도메인 — ✅ 적용 완료

1. ✅ Pages 프로젝트 `dotway` (`dotway.pages.dev`) 생성
2. ✅ Custom Domain `dotway.yunyun.page` active (검증·인증서 발급 완료)
   - API로 도메인을 붙이면 DNS가 자동 생성되지 않아, CNAME `dotway.yunyun.page → dotway.pages.dev` (Proxied)를 수동 등록해 활성화했습니다.
3. ✅ Zone `yunyun.page` SSL/TLS: `Full (Strict)`로 변경 완료

## 4. 첫 실행 확인 순서

1. ✅ `Deploy DotWay to Cloudflare Pages` 수동 실행 성공 확인 (2026-12-10)
2. ✅ https://dotway.yunyun.page 접속 확인 (영어 홈·판정·매수표 SSR 렌더링)
3. ✅ `/ko/` 접속 확인 (`lang="ko"`, hreflang, 한국어 FAQ)
4. Actions `Sync macro data & AI brief (6h)` → **Run workflow** (키 등록 후 `live`/`providerA:primary` 태그 확인)
   - 키가 있으면 FRED `live` + AI 모델 태그(`providerA:primary` 등)가 스냅샷/브리프에 기록됨
   - 키가 없어도 `fallback_cached` + `rule_fallback`으로 커밋되고 재배포까지 진행됨
5. 이후 6시간 크론(`0 */6 * * *`)이 자동 커밋 + 같은 워크플로 내 재배포를 수행

## 5. 참고: 왜 동기화 워크플로가 직접 배포하나

`GITHUB_TOKEN`으로 push한 커밋은 다른 워크플로를 트리거하지 않으므로,
`sync-6h-data.yml`이 커밋 후 테스트→빌드→`wrangler pages deploy`를 같은 잡에서 수행합니다.
(별도 PAT를 쓰지 않기 위한 설계)
