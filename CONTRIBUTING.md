# Contributing to InstaCurate AI

Thank you for helping improve InstaCurate AI!

## Principles
1. **Zero-Cost & Local-First:** Never introduce paid APIs, mandatory backends, ad SDKs, or telemetry.
2. **Respect Platform Boundaries:** Be honest about what PWA, Android, and iOS allow. Never simulate features or bypass OS permissions or Instagram terms.
3. **Permissive Licensing:** All added dependencies, models, fonts, and demo assets must be MIT/Apache-2.0/BSD/CC0 compatible and listed in `THIRD_PARTY_NOTICES.md`.
4. **No Private Data:** Never commit personal photos, GPS coordinates, signing keys, or `.keystore` files.

## Development Workflow
```bash
pnpm install
pnpm test
pnpm --filter @instacurate/web build
```
Run `pnpm lint` and `pnpm typecheck` before submitting a pull request.
