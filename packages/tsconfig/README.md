# @nextcalc/tsconfig

Shared TypeScript configuration for every workspace. A workspace adds
`"@nextcalc/tsconfig": "workspace:*"` to `devDependencies` and extends one preset, then states only how
it differs. Because this is a package, turbo's package hashing invalidates every dependent's `typecheck`
cache when a preset changes.

| Preset | For |
|:-------|:----|
| `base.json` | Strictness and module settings; extended by the other presets, not used directly |
| `next.json` | Next.js apps (`apps/web`): DOM libs, `jsx: preserve`, the Next plugin |
| `library.json` | Internal source packages and the API (`noEmit`) |
| `worker.json` | Cloudflare Workers (`apps/workers/*`): `lib: ["ESNext"]`, no ambient types |

```jsonc
{ "extends": "@nextcalc/tsconfig/library.json", "include": ["src/**/*"] }
```

## Rules

- Presets carry no `include`, `exclude` or `files`: those resolve relative to the file that declares them,
  so each workspace states its own.
- `base.json` leaves `lib`, `types`, `jsx` and `noEmit` to the presets and workspaces, because only they know where
  the code runs and whether they emit. The presets are plain JSON because Biome parses `packages/tsconfig/*.json` without comments.
- Workers list their generated `worker-configuration.d.ts` (`wrangler types`) in their own `include`.
- Packages whose sources and tests need different environments (`math-engine`, `plot-engine`) make
  `tsconfig.json` a TypeScript 7 build-mode solution file over `tsconfig.src.json` and `tsconfig.test.json`
  and type-check with `tsc -b`. Both projects are non-composite with `noEmit` and never reference each other
  (a reference to a project that disables emit fails with TS6310).
