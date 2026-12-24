# Pulumi Turnstile preview

Reviewed on November 21, 2026, after signed commit `af542f2` recorded the preceding token-provisioning evidence. This is preview acceptance for the current Turnstile-only program, not approval to deploy it or acceptance of the remaining infrastructure phases.

## Configuration and prerequisites

The user explicitly selected the existing preview hostname, not the production hostname. The selected personal stack remains `thoemmi/thomasfreudenberg-com/prod`; its name does not change the permitted hostname or authorize production changes.

- `accountId`: `793661c08bd57a91c7774c5dcc423325`, nonsecret.
- `commentHostname`: `thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev`, nonsecret.
- `cloudflareApiToken`: the existing encrypted credential, preserved without re-entry or scope changes.

The ignored `infra/Pulumi.prod.yaml` remains mode `0600`. A zone ID is unnecessary for this account-level resource and was not added. No Jekyll sitekey, Worker binding, route, DNS record, or canonical-hostname decision was changed. An authenticated paginated Turnstile inventory immediately before the preview confirmed zero existing widgets, so there was no import candidate.

Pulumi CLI/SDK 3.277.0 and Cloudflare provider 6.24.0 were used inside the Dev Container. Pulumi installed that exact provider plugin in the container on first use; no host tool was installed.

## Preview and reviewed result

From `infra/` inside the Dev Container:

```shell
pulumi preview --stack thoemmi/thomasfreudenberg-com/prod \
  --non-interactive --refresh=false --json --suppress-outputs \
  --show-secrets=false --color never
```

The first run stopped at provider schema validation: `clearanceLevel: noClearance` was rejected because the valid no-cookie value is `no_clearance`. Corrected that single value in `infra/index.ts` without changing the intended behavior. TypeScript alone had not caught it because the input is typed as a string.

The repeated preview exited 0 with no diagnostics and exactly three proposed creates:

| Object | Operation | Meaning |
| --- | --- | --- |
| `thomasfreudenberg-com-prod` | Create | Pulumi stack metadata, not a Cloudflare hosting resource |
| `cloudflare` | Create | Explicit provider configuration, version 6.24.0 |
| `comment-turnstile` | Create | One protected Turnstile widget |

There are no proposed updates, replacements, or deletions. The widget uses the selected account and only the reviewed preview hostname, name `thomasfreudenberg-com-prod-comments`, Managed mode, `no_clearance`, world region, `botFightMode: false`, `offlabel: false`, and `protect: true`. Its provider reference points to the explicit Cloudflare provider. No DNS, custom domain, redirect, analytics, WAF rule, Worker code, or binding appears in the preview.

Provider `apiToken` is displayed as `[secret]`; the full captured JSON was checked for absence of the actual token. Only whitelisted metadata was printed, stack outputs were suppressed, and no plaintext credential or full preview JSON was saved in the repository. No saved deployment plan was created.

## Post-preview checks and boundaries

Read-only checks after the successful preview confirmed:

- Pulumi still reports zero resources and `[]` update history.
- Cloudflare still returns HTTP 200 with zero widgets and total count zero.
- The reviewed account/hostname values remain set; the token is still ciphertext and the file is still `0600` and ignored by Git.

Static infrastructure typechecking, Markdown lint, and `git diff --check` passed. No automated deployment tests were added. The provider-value correction and new preview documentation remain uncommitted.

No `pulumi up`, import, refresh, destroy, widget creation, secret rotation/handoff, Wrangler upload, activation, DNS/domain change, push, or deployment was performed. The canonical hostname and Web Analytics decisions remain open. Re-inventory and review a fresh preview before any separately approved deployment; this preview is not a guarantee that the later create API or end-to-end comment flow will succeed.
