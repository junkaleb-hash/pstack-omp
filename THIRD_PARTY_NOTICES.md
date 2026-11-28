# Third-Party Notices

This repository's own OMP adapter layer (`pstack/omp/`, `pstack/docs/harness/omp.md`, and root documentation) is released under the MIT License (see [`LICENSE`](LICENSE)).

The upstream files bundled here come from the following projects and retain their original licenses and copyright notices verbatim.

## pstack (MIT)

- Location: `pstack/` (excluding `pstack/omp/` and `pstack/docs/harness/omp.md`)
- Upstream: <https://github.com/cursor/plugins/tree/main/pstack>
- Synced version: `0.15.48`
- Synced upstream commit: `005d8f6e8ec057b738adcd08a08b30db0478402d` (2026-11-28)
- License: MIT, Copyright (c) 2026 Lauren Tan. Full license text is preserved at [`pstack/LICENSE`](pstack/LICENSE).

All upstream `pstack` skills, playbooks, principles, and agent definitions are mirrored byte-for-byte without modification. `harness/pstack-omp/` is generated mechanically from those upstream files and the OMP adapter (`pstack/docs/harness/omp.md`) via `node pstack/omp/bin/generate-omp-tree.mjs`.

## cursor-team-kit & harness generator (MIT)

- Location: `cursor-team-kit/skills/deslop/`, `cursor-team-kit/LICENSE`, and `scripts/generate-pstack-harness-trees.mjs`
- Upstream: <https://github.com/cursor/plugins>
- Synced upstream commit: `005d8f6e8ec057b738adcd08a08b30db0478402d` (2026-11-28)
- License: MIT, Copyright (c) 2026 Cursor. Full license text is preserved at [`cursor-team-kit/LICENSE`](cursor-team-kit/LICENSE).

`cursor-team-kit/skills/deslop/` is included because upstream `pstack` playbooks invoke the `deslop` skill before commits. `scripts/generate-pstack-harness-trees.mjs` is included so anyone can run `node pstack/omp/bin/generate-omp-tree.mjs` locally to reproduce and verify `harness/pstack-omp/`.
