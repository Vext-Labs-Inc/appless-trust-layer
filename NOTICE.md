# Notice

This repository is a derivative of **AppLess** by Thesys Inc. and contributors, <https://github.com/thesysdev/appless>, licensed MIT (see `LICENSE`, "Copyright (c) 2026 Thesys Inc."; that notice is kept unchanged). The base is upstream commit `9867af9` (2026-07-16).

## Added by Vext Labs (MIT, same licence)

- `src/genos/safety/` (URL policy, deep-link and form guards, redaction), wired into `src/genos/GenOS.tsx`, `store.ts`, `tools/images.ts`, `ui/shared/media.tsx`
- `src/genos/actions/` (risk tiers, receipt log, pluggable executor) and the confirmation sheet; `docs/honest-actions.md`
- `src/genos/stream.ts` hardening (residual SSE flush, stall watchdog, friendly error mapping)
- `src/genos/kernel/session.ts` (optional client for a signed-receipts backend)
- `scorecard/` and `docs/scorecard.md` (GenUI scorecard corpus and harness), `scripts/check-contract-drift.mjs`, `.github/workflows/ci.yml`, `SECURITY.md`, and the tests under `__tests__/`

## Changed from upstream

- `src/genos/telemetry.ts`: the upstream project's analytics key was removed. Analytics are off unless you set `EXPO_PUBLIC_POSTHOG_KEY` to your own key.
- `src/genos/shell/KeyGate.tsx`: the API-key field is masked (`secureTextEntry`).
- `package.json`: two scripts added, `check:drift` and `scorecard`.
- `.env.example`: the comments were rewritten and the environment variables for the added features were documented.
