# Cache Components evidence

The evidence that `docs/superpowers/specs/2026-11-19-cache-components-design.md` and the plan
`docs/superpowers/plans/2026-11-19-cache-components.md` cite, copied from the git-ignored run directory
`.claude/run/2026-11-16/cc/` so that it can be read from the tree. `cc/X` in the spec and the notes is
`notes/X-*.md` here.

| Path in this directory | Source in `.claude/run/2026-11-16/cc/` | Spec cite |
|---|---|---|
| `README.md` | written by the plan's Task 2: this table, the rewrite rule below and the sentence above | none |
| `notes/A-next-docs.md` to `notes/O-spike5-restore.md` (15 files, names unchanged) | `A-next-docs.md` to `O-spike5-restore.md` | `cc/A` to `cc/O` |
| `notes/P-rehearsal.md` (what the plan's rehearsal in throwaway clones measured) | `P-rehearsal.md` | `cc/P` sections 1 to 13 (R1, R60 to R64, M0, K7; sections 12 and 13, added 2026-12-01: the measures on next 16.5.0-rc.1 and the K9 early-warning A/B) |
| `patches/spike.patch`, `spike3a.patch`, `spike3b.patch`, `spike4.patch`, `spike5.patch` | same names | `cc/spike*.patch` |
| `tables/spike4-head-table.md`, `tables/spike4-spike-table.md` | same names | `cc/L` step 1 (R53) |
| `logs/build-cc.log.txt`, `logs/spike-build-2.log.txt`, `logs/spike5-build.log.txt`, `logs/spike5-restore-build.log.txt` | `build-cc.log`, `spike-build-2.log`, `spike5-build.log`, `spike5-restore-build.log` | `cc/build-cc.log`; banners; route tables |
| `spikes/zz-spike4-locale.spec.ts.txt`, `spikes/zz-spike5.spec.ts.txt`, `spikes/i-count.mjs.txt` | `spike4-new-files/apps/web/e2e/zz-spike4-locale.spec.ts`, `spike5-new-files/apps/web/e2e/zz-spike5.spec.ts`, `i-count.mjs` | R55 to R57; the plan's E3 |
| `baseline.md` | written by the plan's Task 1 | M0 |
| `m1.md`, `m2.md`, `m3.md`, `closing.md` | written by the plan's Tasks 15, 20, 27 and 30; Task 31 fills its `## Time to first byte` and `## Development server` sections and appends two lines to its `## Server log` section | M1 to M4 |

## Names

`*.log` is git-ignored (`.gitignore:9`), so the build logs end in `.log.txt`. The spike specs and the counting
script end in `.txt`, so that no test runner or type-checker picks them up. The patches are reference text: none
is applied.

## The rewrite rule

Three notes and one build log carried absolute paths of the machine that ran the spikes. The copy applied these four
replacements, in this order, to every copied file, and changed nothing else; every file has the line count of its
source.

1. The repository's absolute path, with its trailing forward slash, became empty, so the path reads from the
   repository root.
2. The same path without a trailing slash became `the repository root`.
3. The repository's absolute path in backslash form, with its trailing backslash, became empty.
4. The pnpm home directory in backslash form, with its trailing backslash, became `<pnpm home>` followed by a
   backslash.

The copy derived each prefix on the machine of the run (the repository root from Git, the pnpm home and the user
name from the environment), so no copied file and no line of the plan names a local path or user; it then checked
that no copied file contains the user name. Sections 12 and 13 of `notes/P-rehearsal.md` name a deleted throwaway clone by a path under the home directory (`~/...`); it names no user and no drive.

Paths into the run directory (`.claude/run/2026-11-16/...`) were already relative to the repository root and are
unchanged. The run directory is git-ignored, so those paths name files that exist only on the machine of the run.
