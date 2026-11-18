# NextCalc Pro documentation

The documentation lives in this folder and is versioned with the code. The root [README](../README.md) is the project overview; [DEVELOPMENT.md](../DEVELOPMENT.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) cover day-to-day work in the repository.

The GitHub wiki is no longer maintained from this repository (the owner has yet to decide what happens to the live wiki); these pages are the source of truth.

## Guides

| Page | What it covers |
|:-----|:---------------|
| [SETUP.md](./SETUP.md) | Database (Neon) and OAuth (Google, GitHub) setup, environment variables, troubleshooting |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Deploying the web app to Vercel and the three Workers to Cloudflare, CI/CD, post-deploy checks |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System design, package graph, data flow, authentication, security, design decisions |
| [HANDOFF.md](./HANDOFF.md) | State snapshot after wave 1 of the competitive roadmap landed |
| [ROADMAP.md](./ROADMAP.md) | The open backlog, ranked |

## Reference

| Page | What it covers |
|:-----|:---------------|
| [reference/graphql.md](./reference/graphql.md) | The GraphQL API: queries, mutations, subscriptions, types, DataLoaders |
| [reference/database-schema.md](./reference/database-schema.md) | Prisma models, relationships and enums |
| [reference/cloudflare-workers.md](./reference/cloudflare-workers.md) | The CAS, export and rate-limiter Workers |
| [reference/math-engine.md](./reference/math-engine.md) | `@nextcalc/math-engine` modules with usage examples (its code blocks are run by a test) |
| [reference/plot-engine.md](./reference/plot-engine.md) | `@nextcalc/plot-engine`: renderer pipeline and colormaps |
| [reference/i18n.md](./reference/i18n.md) | Locales, translation files and the translation workflow |
| [reference/faq.md](./reference/faq.md) | Common issues and answers |

## Design specs

| Page | What it covers |
|:-----|:---------------|
| [superpowers/specs/2026-11-16-witness-line-ink-design.md](./superpowers/specs/2026-11-16-witness-line-ink-design.md) | NextCalc 2.0 design spec (draft, pending the owner's read) |
| [superpowers/plans/2026-11-16-witness-s1-verify-core.md](./superpowers/plans/2026-11-16-witness-s1-verify-core.md) | Witness S1 implementation plan (verify core and root receipts; 19 tasks) |
| [superpowers/plans/2026-11-16-witness-s2-ink-and-light-foundation.md](./superpowers/plans/2026-11-16-witness-s2-ink-and-light-foundation.md) | Witness S2 implementation plan (the Ink & Light visual foundation; 17 tasks) |
| [superpowers/ledgers/2026-11-16-witness-s1-verify-core.md](./superpowers/ledgers/2026-11-16-witness-s1-verify-core.md) | Witness S1 ledger (Tasks 1-19 and Steps A-C complete; the final whole-branch review, rulings 40-49, fix wave and polish round; the spec 6.1 exit-gate walk; open-items register) |
