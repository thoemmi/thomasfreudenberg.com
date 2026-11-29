# Repository Guidance

## Source of truth

- Read `MODERNIZATION_PLAN.md` before making migration changes.
- Until the documented branch cutover is complete, `origin/gh-pages` is the live Jekyll baseline. The old `master` branch contains the legacy Pretzel/Azure implementation.
- Keep existing posts, comments, assets, permalinks and legacy redirects intact unless the user explicitly approves a content change.

## Working agreement

- Work through one reviewable plan item at a time.
- Do not close an explicit decision gate without asking the user.
- Mark a plan checkbox complete only after its acceptance criterion was verified, and add the evidence to the plan.
- Keep changes uncommitted and unpushed until the user explicitly requests otherwise.
- Do not make manual Cloudflare dashboard changes as a substitute for the planned Pulumi configuration.
- Before destructive DNS, Cloudflare, GitHub or branch operations, capture the current read-only state and obtain explicit approval.

## Development and validation

- The Dev Container is the supported development environment. Do not require host installations of Ruby, Jekyll, Node.js, Wrangler or Pulumi.
- Do not edit or commit generated `_site` content.
- Pin runtime, package and action versions deliberately; do not use floating `latest` versions.
- Run the validation required by the active plan phase and report the exact result.
- Preserve secrets: never commit credentials, private keys, decrypted Pulumi values or local environment files.

## Ownership boundaries

- Pulumi TypeScript owns durable Cloudflare infrastructure documented in the plan.
- Wrangler owns Worker code and static-asset deployments.
- Normal article and comment deployments must not execute Pulumi.
- Pulumi and Wrangler must not both manage the same domain, route or binding.
