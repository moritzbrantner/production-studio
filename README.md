# Production Studio

Hash-bound human review of generated content candidates. Producers (asset tools and agents) submit candidate
revisions with exact provenance, reviewers comment and decide in the browser inbox, and the producer integrates
exactly the approved revision. It is game-neutral: each game or tool is a project.

## Run it locally (no account)

```sh
(cd frontend && bun install --frozen-lockfile && bun run build)
cargo run -- serve --local
```

Open <http://127.0.0.1:8738/>; the inbox signs in by itself. A producer such as asset-tooling submits with the
token kept in `data/local-tokens.json`:

```sh
export PRODUCTION_STUDIO_URL=http://127.0.0.1:8738 PRODUCTION_STUDIO_PROJECT=asset-tooling
export PRODUCTION_STUDIO_TOKEN=$(jq -r .producer data/local-tokens.json)
# in asset-tooling, for a built kit:
bun scripts/production-studio-submit.ts submit <release> --bundle <build-dir> --entries '*'
```

Local mode serves only on loopback and never beside an identity provider. The hosted studio signs reviewers in with
OpenID Connect or a Moenarch account instead; see [docs/PRODUCTION_STUDIO.md](docs/PRODUCTION_STUDIO.md) for the
API, the candidate manifest, the workflow and hosting.

## Develop

```sh
cargo test && cargo clippy --all-targets && cargo fmt --check
(cd frontend && bun test && bun run build)
uv run --with playwright scripts/smoke-production-studio.py   # Chromium against `serve --dev`
```

The code and its history were extracted from moritzbrantner/mmorpg (`crates/production-studio`); issue numbers in the
docs and comments refer to that repository unless they name another.
