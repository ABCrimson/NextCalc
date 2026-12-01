## Step 1
```
 M apps/web/app/[locale]/complex/page.tsx
 M apps/web/app/[locale]/forum/[id]/page.tsx
 M apps/web/app/[locale]/forum/new/page.tsx
 M apps/web/app/[locale]/forum/user/[id]/page.tsx
 M apps/web/app/[locale]/layout.tsx
 M apps/web/app/[locale]/learn/[topic]/page.tsx
 M apps/web/app/[locale]/learn/page.tsx
 M apps/web/app/[locale]/page.tsx
 M apps/web/app/[locale]/problems/[id]/resolve-problem.ts
 M apps/web/app/[locale]/problems/page.tsx
 M apps/web/app/[locale]/worksheets/page.tsx
 D apps/web/app/layout.test.ts
 D apps/web/app/layout.tsx
 M apps/web/app/sitemap.ts
 M apps/web/components/layout/navigation.tsx
 M apps/web/i18n/request.ts
 M apps/web/lib/graphql/rsc-client.ts
 M apps/web/lib/stack-env.ts
 M apps/web/next.config.ts
?? apps/web/e2e/zz-spike5.spec.ts
---
 apps/web/app/[locale]/complex/page.tsx             |   6 +-
 apps/web/app/[locale]/forum/[id]/page.tsx          |   3 +
 apps/web/app/[locale]/forum/new/page.tsx           |   3 +
 apps/web/app/[locale]/forum/user/[id]/page.tsx     |   3 +
 apps/web/app/[locale]/layout.tsx                   | 230 ++++++++++++++++++---
 apps/web/app/[locale]/learn/[topic]/page.tsx       |   7 +-
 apps/web/app/[locale]/learn/page.tsx               |   8 +-
 apps/web/app/[locale]/page.tsx                     |   6 +-
 .../app/[locale]/problems/[id]/resolve-problem.ts  |   3 +
 apps/web/app/[locale]/problems/page.tsx            |   3 +
 apps/web/app/[locale]/worksheets/page.tsx          |   3 +
 apps/web/app/layout.test.ts                        | 117 -----------
 apps/web/app/layout.tsx                            | 174 ----------------
 apps/web/app/sitemap.ts                            |   2 +-
 apps/web/components/layout/navigation.tsx          |   5 +-
 apps/web/i18n/request.ts                           |  25 ++-
 apps/web/lib/graphql/rsc-client.ts                 |   3 +
 apps/web/lib/stack-env.ts                          |   9 +
 apps/web/next.config.ts                            |  26 ++-
 19 files changed, 272 insertions(+), 364 deletions(-)
```
patch exists (42719 bytes); untracked zz-spike5.spec.ts copied to spike5-new-files and removed
## Step 2 after tar
tree clean after tar (status and diff empty)
## Step 3: port 3005 free (no LISTENING)
## Step 4: build exit 0; deprecated line: 0
Step 4 correction: log line 16 prints the experimental.useCache deprecation warning (backticked); build exit 0. Final status/diff empty, port 3005 free.
