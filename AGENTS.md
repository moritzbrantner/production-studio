# Repository guidance

A review service for generated content. `docs/PRODUCTION_STUDIO.md` is the reference for the API, the manifest, the workflow and hosting; `docs/adr/` has the decisions. Issue numbers in documents and comments refer to `moritzbrantner/mmorpg` unless they name another repository.

## Boundaries

- The service is game-neutral. It knows assets by ID and candidates by digest, links no game crate and has no write path into a game. A game or tool is a `[[projects]]` entry in the configuration, never a branch in the code.
- Candidate manifests, producer receipts and geometry exports are opaque bytes to the service.
- `src/review.rs` owns the workflow and the audit trail, `src/manifest.rs` the review identity, `src/auth.rs` who may act, `src/server.rs` the HTTP API. The inbox in `frontend/` is a client of that API and decides nothing itself.

## Invariants

- A decision binds to exact bytes. Every field that changes what a reviewer sees is part of the review identity; the GitHub reference is not.
- Earlier manifests keep their identity: a new optional field is left out of the identity while it has its default value.
- Stale or conflicting actions, and missing or altered bytes, are refused.
- The actor always comes from the credential, never from the request. A producer cannot decide and a reviewer cannot submit.
- `--local` and `--dev` serve only on loopback and never beside an identity provider.
- Producer tokens are stored only as SHA-256 in the configuration. `data/` holds local tokens and state and stays out of Git.

## Validation

- `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked`
- In `frontend/`: `bun install --frozen-lockfile`, `bun test`, `bun run build`
- For changes to the inbox or viewer, also `uv run --with playwright scripts/smoke-production-studio.py`. CI does not run it.

Update `docs/PRODUCTION_STUDIO.md` in the same change as the API, the manifest or the configuration.
