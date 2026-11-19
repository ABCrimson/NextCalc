<div align="center">
  <img src="https://raw.githubusercontent.com/ABCrimson/NextCalc/main/docs/assets/banner.svg" alt="NextCalc Pro" width="100%" />
</div>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16.5-000?logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/React-19.3-61DAFB?logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/github/actions/workflow/status/ABCrimson/NextCalc/ci.yml?branch=main&label=CI&logo=github" alt="CI" />
  <img src="https://img.shields.io/badge/license-MIT-22c55e" alt="License" />
  <img src="https://img.shields.io/badge/deploy-nextcalc.io-000?logo=vercel&logoColor=white" alt="Deployed" />
  <img src="https://img.shields.io/badge/i18n-8_languages-a78bfa" alt="i18n" />
  <img src="https://img.shields.io/badge/edge-3_workers-F38020?logo=cloudflare&logoColor=white" alt="Workers" />
</p>

### What's New

> [!NOTE]
> **Current release: v1.5.2** — forum SSR now executes GraphQL in-process (no more "Post not found" streams), the admin profile renders its Architect tier, and the forum background became a compositor-only OKLCH aurora — on top of v1.5.1's hotfixes (avatars, comment upvotes, comment posting, Lorenz particles, ODE auto-fit, PDE 3D colormap) and the 2026-07 evergreen sweep. Full detail in [CHANGELOG.md](CHANGELOG.md).

> **Evergreen bump (2026-11-16, unreleased):** every dependency re-pinned to its newest release on any channel, on top of the 2026-08-27 bump (63 bumps; TypeScript 7.1-dev gates **all 10 code packages**) — Next.js 16.5 canary (still `next build --webpack`: `@serwist/next` does not support Turbopack), Hono 5 RC, `@sentry/nextjs` 11, Motion 14, Vitest 5.1, Biome 2.6 (its Markdown formatter is available but stays off in `biome.json`), pnpm 12.22, Node 26.13.1 for CI and the Workers (every 27 alpha and the 28 nightly crash `next start`). `rxjs` stays at 8.0.0-alpha.14 because the RxJS 9 beta breaks `@apollo/client`.

<details>
<summary><strong>Highlights</strong></summary>

| Category | Improvements |
|:---------|:-------------|
| **Dependencies** | Next.js 16.5 canary, React 19.3 canary, TypeScript 7.1-dev native (all 10 code packages), GraphQL 17, Apollo 5.5, Prisma 8.1 dev, Three.js 0.187-line, Biome 2.6, Turbo 2.11, Vitest 5.1, Wrangler 4.x, pnpm 12 |
| **Newest idioms** | TSL-compute Lorenz particles, GTAO SSAO, next-intl `useFormatter`, serwist 10, tagged-PDF export (modern-pdf-lib), modern-cmdk command palette |
| **Lint sweep** | Biome 2.x — 2,222 warnings + 221 infos → 0 warnings (real fixes; only documented, principled overrides) |
| **CI/CD** | Node 26.13.1, TypeScript 7 native typecheck gates all 10 code packages (single job, no advisory track), gate green |

</details>

<h3 align="center">Scientific Calculator &amp; Mathematical Visualization Platform</h3>

<p align="center">
  49 pages &middot; 8 languages &middot; GPU-accelerated WebGL / WebGPU &middot; Edge computing
</p>

<p align="center">
  <a href="https://nextcalc.io"><strong>Live Demo</strong></a> &nbsp;&middot;&nbsp;
  <a href="#-quick-start">Quick Start</a> &nbsp;&middot;&nbsp;
  <a href="docs/README.md">Docs</a> &nbsp;&middot;&nbsp;
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

<br />

---

## Highlights

<table>
<tr>
<td width="33%" valign="top">

**Scientific Calculator**
Full-featured calculator with expression history, LaTeX rendering, keyboard shortcuts, and statistical analysis panel.

</td>
<td width="33%" valign="top">

**2D / 3D Plotting**
GPU-accelerated function plotting with WebGL 2D, Three.js 3D surfaces, adaptive sampling, 9 colormaps, SSAO, and HDR cubemap themes.

</td>
<td width="33%" valign="top">

**Symbolic Math**
Computer algebra system with symbolic differentiation, integration (15+ rules), Taylor series, limits, and equation solving.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Algorithm Visualizations**
Interactive demos for Transformers, Zero-Knowledge Proofs, Quantum Computing, PageRank, Meta-Learning, and graph algorithms.

</td>
<td width="33%" valign="top">

**Edge Workers**
3 Cloudflare Workers for sub-50ms global symbolic math, LaTeX-to-PDF export, and rate limiting via a SQLite-backed Durable Object.

</td>
<td width="33%" valign="top">

**8 Languages**
Full i18n with 1,500+ keys per locale (1,609 in `en`): English, Russian, Spanish, Ukrainian, German, French, Japanese, Chinese.

</td>
</tr>
</table>

---

## Architecture

```mermaid
graph TB
    subgraph Client["Browser"]
        A["Next.js 16 + React 19.3<br/>Tailwind CSS 4 + Radix UI"]
    end

    subgraph Vercel["Vercel Edge Network"]
        B["App Router + SSR"]
        C["GraphQL API<br/>Apollo Server 5.5"]
    end

    subgraph Cloudflare["Cloudflare Workers"]
        D["CAS Service<br/>Symbolic Math"]
        E["Export Service<br/>LaTeX to PDF / PNG / SVG"]
        F["Rate Limiter<br/>Durable Object"]
    end

    subgraph Storage["Storage Layer"]
        G[("Neon PostgreSQL<br/>Prisma 8")]
        H[("Upstash Redis<br/>Cache + PubSub")]
        I[("R2 Bucket<br/>Exports")]
        J[("Durable Object<br/>Rate Limits")]
    end

    A --> B
    A --> D
    A --> E
    B --> C
    C --> G
    C --> H
    D --> F
    E --> I
    F --> J
```

---

## Tech Stack

| Category | Technology | Version |
|:---------|:-----------|:--------|
| Language | TypeScript | 7.1-dev native (all 10 code packages) |
| Framework | Next.js | 16.5 canary |
| UI Library | React | 19.3 canary |
| Styling | Tailwind CSS | 4.3 |
| Components | Radix UI (unified) | 1.8 rc |
| Animation | Motion (`motion/react`) | 14.x |
| State | Zustand | 5.1 |
| Math | Math.js | 15.2 |
| 3D Rendering | Three.js | 0.187-line |
| LaTeX | KaTeX | 0.19 |
| ORM | Prisma | 8.1 dev |
| Auth | NextAuth | 5.0 beta |
| GraphQL | Apollo Server / Client | 5.5 / 4.4 alpha |
| GraphQL spec | graphql | 17 |
| Cache | Upstash Redis | 1.41 |
| Workers | Hono on Cloudflare | 5.0 rc |
| Build | Turborepo | 2.11 |
| Linting | Biome | 2.6 |
| Testing | Vitest + Playwright | 5.1 / 1.66 alpha |

> Exact pinned versions: dependencies shared by two or more workspaces are pinned once in the `catalog:` of [`pnpm-workspace.yaml`](pnpm-workspace.yaml); every other dependency is pinned in its own package's `package.json`.

---

## Project Structure

```
NextCalc/
├── apps/
│   ├── web/                   # Next.js 16 frontend (port 3005)
│   └── workers/               # Cloudflare Workers
│       ├── cas-service/       #   Symbolic math on the edge
│       ├── export-service/    #   LaTeX to PDF/PNG/SVG export
│       └── rate-limiter/      #   API rate limiting via Durable Object
├── packages/
│   ├── math-engine/           # Core math library (24 subpath modules)
│   ├── plot-engine/           # GPU visualization engine
│   ├── database/              # Prisma 8 shared package
│   ├── graphql/               # GraphQL library (Apollo Server 5.5), mounted by web at /api/graphql
│   ├── contracts/             # Zod schemas shared by web, graphql and the database seed
│   ├── worker-kit/            # Hono JSON-validation hook and error envelope shared by the workers
│   └── tsconfig/              # Shared tsconfig presets
└── docs/                      # Documentation
```

<details>
<summary><strong>apps/web</strong> — 49 page routes</summary>

```
app/[locale]/
├── algorithms/           # Algorithm hub + 10 sub-pages
│   ├── astar/            #   A* pathfinding
│   ├── crypto/           #   Cryptography (ZKP, differential privacy)
│   ├── dijkstra/         #   Dijkstra's shortest path
│   ├── graph-traversal/  #   BFS / DFS
│   ├── graphs/           #   Graph theory intro
│   ├── meta-learning/    #   MAML playground
│   ├── mst/              #   Minimum spanning tree
│   ├── pagerank/         #   PageRank with 3D spheres
│   ├── quantum/          #   Quantum computing sim
│   ├── transformers/     #   Transformer attention
│   └── zero-knowledge/   #   Zero-knowledge proofs
├── auth/signin/          # OAuth sign-in (GitHub, Google)
├── chaos/                # Lorenz attractor + bifurcation (WebGPU)
├── complex/              # Complex number operations
├── formulas/             # Formula library (70+ formulas)
├── forum/                # Community forum with GraphQL
├── fourier/              # Fourier analysis
├── game-theory/          # Nash equilibrium solver
├── gpu-lab/              # WebGPU simulation gallery
├── graphs-full/          # Full graph algorithm suite
├── learn/                # Interactive learning platform
├── matrix/               # Matrix operations
├── ml-algorithms/        # ML algorithm demos
├── pde/                  # PDE solver (heat, wave, Laplace) + 3D view
├── plot/                 # 2D/3D function plotter + relations + regression
├── practice/             # Practice problems + Infinite Drill
├── problems/             # Problem browser + number theory
├── profile/              # User profile
├── settings/             # User settings
├── share/[code]/         # Shared calculation pages
├── solver/               # Equation + ODE solver
├── stats/                # Statistics calculator
├── symbolic/taylor/      # Taylor series expansion
├── templates/            # Calculation templates
├── units/                # Unit converter
├── worksheet/            # Jupyter-like worksheet editor
└── worksheets/           # My Worksheets listing
```

</details>

<details>
<summary><strong>packages/math-engine</strong> — 24 subpath export modules (key modules shown)</summary>

| Module | Description |
|:-------|:------------|
| `parser/` | Expression parser + evaluator |
| `symbolic/` | Differentiation, integration, simplification, series, limits |
| `cas/` | Computer algebra system |
| `matrix/` | Matrix operations, eigenvalues, decompositions |
| `stats/` | Statistics, distributions, regression |
| `complex/` | Complex number arithmetic |
| `calculus/` | Vector calculus, line/surface integrals |
| `differential/` | Differential equations |
| `solver/` | Algebraic + ODE equation solver |
| `units/` | Unit conversion engine |
| `fourier/` | FFT, IFFT, spectral analysis, Fourier series |
| `graph-theory/` | Graph algorithms (MST, topological sort, SCC, max flow, TSP, coloring) |
| `game-theory/` | Nash equilibrium, dominant strategies |
| `prover/` | Logic core + proof search |
| `algorithms/` | Sorting, searching, shortest paths (Dijkstra, A*), PageRank, crypto, ML |
| `equivalence/` | CAS answer-equivalence grading (`checkEquivalence`) |
| `trace/` | StepTrace — structured step-by-step solution steps |
| `verify/` | Witness: independent checks of engine results, with receipts (`verifyRoots`, `verifyEvaluation`, `verifyGraphSamples`, `verifyRelationSamples`, `verifyDerivative`) |
| `intent/` | The Line's intent module: normalize, classify and compile one input, and its four views (spec 3.9) |

</details>

<details>
<summary><strong>packages/plot-engine</strong> — GPU rendering pipeline</summary>

- **WebGL 2D Renderer** — primary 2D backend with GLSL shaders
- **Three.js 3D Renderer** — surface plots, parametric curves, SSAO, HDR cubemaps
- **WebGPU Compute** — PDE/ODE solvers, bifurcation diagrams
- **Canvas 2D Fallback** — software renderer for legacy browsers
- **9 Colormaps** — viridis, inferno, magma, plasma, cividis, coolwarm, spectral, turbo, rainbow

</details>

---

## Quick Start

```bash
git clone https://github.com/ABCrimson/NextCalc.git
cd NextCalc
pnpm install
cp apps/web/.env.example apps/web/.env.local
# Edit .env.local with your credentials (see docs/SETUP.md)
pnpm dev
# Open http://localhost:3005
```

> **Prerequisites**: Node.js >= 26 (root `engines.node` `>=26.0.0`; Vercel builds on its latest 26.x; CI, `.nvmrc` and the Workers pin 26.13.1, the newest build that runs this repository), pnpm 12.22.0

---

## Documentation

| Document | Description |
|:---------|:------------|
| **[DEVELOPMENT.md](DEVELOPMENT.md)** | Developer guide, commands, and conventions |
| **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** | System architecture and design decisions |
| **[docs/SETUP.md](docs/SETUP.md)** | Database (Neon) and OAuth (Google, GitHub) setup |
| **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** | Deployment guide for Vercel and Cloudflare |
| **[docs/ROADMAP.md](docs/ROADMAP.md)** | Feature roadmap and backlog |
| **[CHANGELOG.md](CHANGELOG.md)** | Version history |
| **[docs/README.md](docs/README.md)** | Documentation index: API, math engine and database schema reference |

---

## Contributing

Contributions are welcome! Please read the [Contributing Guide](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before submitting a pull request.

---

## License

[MIT](LICENSE) &copy; 2025-2026 Albert Badalov
