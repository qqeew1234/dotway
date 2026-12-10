# TC-01 ~ TC-15 검증 매트릭스

자동 검증은 `npm test` + `check:i18n` + `check:arch` + `check:dist`로 수행.
실시간 브라우저에서만 확인 가능한 항목(TC-07 차트 데이터셋, TC-15 모바일 시트)은
스토어/빌드 산출물 단위 테스트와 체크로 대체하고, 프리뷰 서버 육안 확인을 병행했습니다.

| TC | 내용 | 검증 위치 | 결과 |
|---|---|---|---|
| TC-01 | 기본 점도표 `[34,28,18,11,6,3]` | `test/quant.test.ts` | ✅ |
| TC-02 | 783조합 합계 100, 전 비중 ≥0 정수 | `test/quant.test.ts` | ✅ |
| TC-03 | 대폭 인하 시 `longBonds≥35, shortCash≤15` | `test/quant.test.ts` | ✅ |
| TC-04 | TLT 전액보유, 볼록성 반영 `val2Y≈$9,919` | `test/quant.test.ts` (허용오차 ±$5; 계산값 $9,918) | ✅ |
| TC-05 | +250bp 극단 충격에도 평가액 양수 | `test/quant.test.ts` | ✅ |
| TC-06 | 원금 0 / 손실 0 경계값 NaN 없음 | `test/quant.test.ts` | ✅ |
| TC-07 | Custom→DotPlot 토글 시 드롭다운 닫힘, `bondSliderManual=false` 리셋, 차트 커스텀 데이터셋 제거 | `test/store.test.ts` + 컴포넌트 `custom` 데이터셋 조건부 렌더 | ✅ |
| TC-08 | JS 없는 초기 HTML에 title/OG/JSON-LD/판정/기본 비중 정적 존재 | `scripts/check-dist.mjs` (빌드 산출물 검사) | ✅ |
| TC-09 | `core/quant` UI·i18n 임포트 0, `ui` 산식·한글 하드코딩 0 | `scripts/check-arch.mjs` | ✅ |
| TC-10 | FRED `"."` 스킵, API 실패 시 `fallback_cached` | `test/macroFeed.test.ts` (Mock fetch) | ✅ |
| TC-11 | Gemini 4단 폴백(Hydrogen→3.8 Flash→3.6 Flash→3.5 Flash Lite), 일일 `quota_exceeded`는 당일 소진 등록 후 즉시 다음 모델·분당 429는 백오프 재시도, 401 시 전체 중단, 전부 실패 시 `rule_fallback` | `test/brief.test.ts` + `test/aiClients.test.ts` | ✅ |
| TC-12 | 테스트 실패 시 배포 차단, 시크릿 비노출 | `test/workflows.test.ts` (YAML 구조·순서 검사) | ✅ |
| TC-13 | en/ko 키 100% 일치, canonical/hreflang/lang | `scripts/check-i18n.mjs` + `test/i18n.test.ts` + `check-dist` | ✅ |
| TC-14 | 이중언어 브리프 스키마·길이제한, rule_fallback 양언어 생성 | `test/brief.test.ts` | ✅ |
| TC-15 | URL 시나리오 복원·클램프, 모바일 바텀시트, tabular-nums | `test/services.test.ts` + `check-dist` (bottom-sheet/tabular-nums 산출물 존재) + 프리뷰 육안 | ✅ |

## 실행 게이트 (전부 통과 시에만 다음 페이즈 진행)

```bash
npm run check:i18n   # en/ko 키 일치
npm run check:arch   # 4계층 경계
npm run typecheck
npm test             # TC-01~TC-15 Mock 포함 전체
npm run build
npm run check:dist   # SSR/hreflang/JSON-LD/sitemap 단언
npm run sync:dry     # 키 없이 fallback 경로 확인
```
