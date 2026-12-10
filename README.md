# DotWay (닷웨이)

**FOMC Done. Bonds or Stocks With Your USD Today?**

연준 점도표(FOMC Dot Plot) 기준으로 신규 USD 자금의 ETF 배분과, 이미 보유한 미국채(TLT·IEF·AGG)의 매각·전환 여부를 즉시 판정하는 단일 페이지 서비스입니다.

- 배포 목표: https://dotway.yunyun.page (영어 기본 `/`, 한국어 `/ko/`)
- 스택: Astro SSG + React Islands + TypeScript, Chart.js, Cloudflare Pages, GitHub Actions

## 개발

```bash
npm ci
npm run dev        # http://localhost:4321
npm test           # 단위 테스트 (TC-01 ~ TC-15 Mock 검증)
npm run build      # 정적 빌드 -> dist/
npm run sync:dry   # 키 없이 FRED 폴백 + rule_fallback 시황 dry-run
```

## 구조 (4계층 + i18n)

| 경로 | 역할 |
|---|---|
| `src/config/` | 상수·계수·FOMC 스냅샷·AI 폴백 체인 (하드코딩 금지 지점) |
| `src/core/quant/` | 순수 산식 엔진 (UI/i18n/API 의존 없음) |
| `src/services/` | 판정 ViewModel, URL 상태, FRED/AI 오케스트레이션 |
| `src/i18n/` | EN(기본)/KO 사전, 키 일치 강제 |
| `src/ui/` | 토큰·스토어·컴포넌트 (산식 작성 금지) |
| `scripts/` | 6시간 동기화, i18n/아키텍처/dist 검증 |

배포 및 Secrets 등록 절차는 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), TC 매트릭스는 [docs/VERIFICATION.md](docs/VERIFICATION.md)를 보세요.

> Informational & Educational Only — Not Financial Advice.
