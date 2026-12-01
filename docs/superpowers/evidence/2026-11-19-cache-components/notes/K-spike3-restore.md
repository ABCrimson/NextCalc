## step1 status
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
 D apps/web/app/layout.tsx
 M apps/web/i18n/request.ts
 M apps/web/lib/graphql/rsc-client.ts
 M apps/web/next.config.ts
## diff stat
 apps/web/app/[locale]/complex/page.tsx             |   6 +-
 apps/web/app/[locale]/forum/[id]/page.tsx          |   3 +
 apps/web/app/[locale]/forum/new/page.tsx           |   3 +
 apps/web/app/[locale]/forum/user/[id]/page.tsx     |   3 +
 apps/web/app/[locale]/layout.tsx                   | 229 ++++++++++++++++++---
 apps/web/app/[locale]/learn/[topic]/page.tsx       |   7 +-
 apps/web/app/[locale]/learn/page.tsx               |   8 +-
 apps/web/app/[locale]/page.tsx                     |   6 +-
 .../app/[locale]/problems/[id]/resolve-problem.ts  |   3 +
 apps/web/app/[locale]/problems/page.tsx            |   3 +
 apps/web/app/[locale]/worksheets/page.tsx          |   3 +
 apps/web/app/layout.tsx                            | 174 ----------------
 apps/web/i18n/request.ts                           |  25 ++-
 apps/web/lib/graphql/rsc-client.ts                 |   3 +
 apps/web/next.config.ts                            |  22 +-
 15 files changed, 257 insertions(+), 241 deletions(-)
## after tar
## final: exit 0 forced; clean
