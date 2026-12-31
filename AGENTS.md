# Repository Guidance

## Source of truth

- Read `docs/dns-cutover.md` before changing hosting or the release sequence.
- `origin/main` is the production source for Cloudflare Workers. Keep GitHub Pages on `origin/gh-pages` for rollback until retirement is explicitly approved. The old `master` branch contains the legacy Pretzel/Azure implementation.
- Keep existing posts, comments, assets, permalinks and legacy redirects intact unless the user explicitly approves a content change.

## Working agreement

- Keep each change focused and independently reviewable.
- Do not close an explicit decision gate without asking the user.
- Report acceptance only after verifying the relevant criteria and recording the evidence.
- Keep changes uncommitted and unpushed until the user explicitly requests otherwise.
- Do not make manual Cloudflare dashboard changes as a substitute for the planned Pulumi configuration.
- Before destructive DNS, Cloudflare, GitHub or branch operations, capture the current read-only state and obtain explicit approval.

## Development and validation

- The Dev Container is the supported development environment. Do not require host installations of Ruby, Jekyll, Node.js, Wrangler or Pulumi.
- Do not edit or commit generated `_site` content.
- Pin runtime, package and action versions deliberately; do not use floating `latest` versions.
- Run the relevant checks from `README.md` and report the exact result.
- Preserve secrets: never commit credentials, private keys, decrypted Pulumi values or local environment files.

## Ownership boundaries

- Pulumi TypeScript owns durable Cloudflare infrastructure documented in `infra/README.md`.
- Wrangler owns Worker code and static-asset deployments.
- Normal article and comment deployments must not execute Pulumi.
- Pulumi and Wrangler must not both manage the same domain, route or binding.
