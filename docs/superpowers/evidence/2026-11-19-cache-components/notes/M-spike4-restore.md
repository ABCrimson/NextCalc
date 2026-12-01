## Step1 status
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
 M apps/web/i18n/request.ts
 M apps/web/lib/graphql/rsc-client.ts
 M apps/web/lib/stack-env.ts
 M apps/web/next.config.ts
?? apps/web/e2e/zz-spike4-locale.spec.ts
## diff stat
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
 apps/web/i18n/request.ts                           |  25 ++-
 apps/web/lib/graphql/rsc-client.ts                 |   3 +
 apps/web/lib/stack-env.ts                          |   9 +
 apps/web/next.config.ts                            |  26 ++-
 18 files changed, 270 insertions(+), 361 deletions(-)
## step2
