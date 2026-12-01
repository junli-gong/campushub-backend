# Lab 10 — Security scan and verification results

Run date: 2026-11-30. Commands ran from the repository root against the checked-in lockfiles after a fresh `npm ci` in the root and `client/`. The audit threshold is **high**: npm exits successfully when only lower-severity findings remain.

## Dependency audit

| Command                                        | Exit | Critical | High | Moderate | Low |
| ---------------------------------------------- | ---: | -------: | ---: | -------: | --: |
| `npm audit --audit-level=high`                 |    0 |        0 |    0 |       26 |   0 |
| `npm --prefix client audit --audit-level=high` |    0 |        0 |    0 |        9 |   0 |

Relevant installed versions after remediation:

```text
express@5.3.0 -> body-parser@2.4.0
mongoose@9.13.1
jose@6.2.19
backend eslint -> cross-spawn@7.1.2
client eslint -> cross-spawn@7.1.2
```

The initial backend scan showed two high findings in `body-parser` and Mongoose. A fresh install and scan also exposed a critical `cross-spawn` advisory, affecting the backend and client development dependency trees. All were resolved before this final scan. The remaining moderate findings are mostly transitive `glob`/`minimatch` paths through Jest, ESLint, and related tools. They remain visible; forced changes to test-tool major versions were outside this lab's high-severity remediation target. See [security-audit.md](security-audit.md) for risk and advisory links.

## Static analysis

`eslint-plugin-security@4.2.1` is enabled in `eslint.config.mts` using its recommended rules. `npm run check` exited **0**: TypeScript, ESLint, and Prettier passed. ESLint reported **0 errors, 1 warning**:

```text
src/services/validation.service.ts:31:5
security/detect-unsafe-regex  Unsafe Regular Expression
```

This heuristic warning concerns the ISO timestamp pattern. The function first rejects strings longer than 35 characters, and the pattern has fixed-width date/time fields plus a one-to-three-digit fractional component. The input and regex work are bounded. The warning is documented rather than silently suppressed.

## Functional and contract checks

| Check                           | Result                                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                      | 99/99 Jest tests and 24/24 Node regression tests passed, including JWT and cross-student access tests (94 before review; review added 5 token-service tests) |
| `npm run test:coverage`         | Passed; 100% statements and branches for the configured services/controllers scope                                                                           |
| `npm run build`                 | Passed                                                                                                                                                       |
| `npm run contract:lint`         | Passed; six existing OpenAPI style warnings remain                                                                                                           |
| `npm --prefix client run check` | Passed                                                                                                                                                       |
| `npm --prefix client test`      | 8/8 passed                                                                                                                                                   |
| `npm --prefix client run build` | Passed                                                                                                                                                       |
| `npx playwright test`           | 6/6 passed across Chromium, Firefox, and WebKit                                                                                                              |
| `npm run ci:check`              | 3/3 CI runner tests passed                                                                                                                                   |

The OpenAPI style warnings concern the existing local server URL, absent license/health 4XX response, unused `User` schema, and two path ambiguity warnings; they do not invalidate the contract. `.github/workflows/ci.yml` now runs both high-severity audit gates during CI.

## Review checks

| Check                                | Observed result                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-lab lockfiles                    | `npm audit --package-lock-only` on the Lab 9 lockfiles reported backend 2 high (`body-parser`, `mongoose`) and 1 critical (`cross-spawn`), client 1 critical (`cross-spawn`). The four advisory IDs cited in the audit exist with those severities                                                                                           |
| Current scans                        | Both audits exit 0 with no high or critical findings (26 and 9 moderate); ESLint has 0 errors and the one documented warning, with no disable comments                                                                                                                                                                                       |
| Security mutations in a scratch copy | Each single change failed at least one test: status changes ignoring the owner, creation or history skipping the identity check, issuer/audience/type checks removed, expired tokens accepted, query or `$`/dotted keys not sanitized, and `requireAuth` not mounted. Before review, removing the issuer/audience/type checks went unnoticed |
| Live API on a scratch port           | Missing tokens on POST and PATCH, an `alg: none` token, and unknown reservation routes returned 401; `type[$gt]` and repeated `type` returned 400; malformed JSON returned a generic 400 without internal details                                                                                                                            |
| Final run                            | `check`, `build`, `npm test` (99 + 24), coverage 100%, `ci:check`, contract lint, client `check`, 8 tests and `build`, and Playwright 6/6 passed                                                                                                                                                                                             |

## Student review

- [x] Reviewed the threat model, middleware, and scan results against the Lab 10 requirements and confirmed the review findings.
- [x] Submitted the repository URL to the Lab 10 Canvas assignment.

Follow-ups applied during review:

- Token signing and verification moved to `src/services/token.service.ts`, so the CLI, tests, and E2E no longer import middleware; new unit tests reject tokens with the wrong issuer, audience, or type.
- The sanitizer no longer checks route params, which are empty at that point; controllers validate path IDs.
- `AGENTS.md` again states the tenant rule and names where tokens are handled.
- [security-audit.md](security-audit.md) explains why confirm/cancel ownership is enforced in the service query, and lists the missing staff role and the test-only secrets as residual risks.
