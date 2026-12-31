# Website infrastructure

[Pulumi](index.ts) manages two Turnstile widgets, the existing Web Analytics site, website DNS, the apex Worker Custom Domain and zone rules. Wrangler owns Worker code, static assets and bindings. Article and comment builds never run Pulumi.

## Validation and preview

From the repository root in the Dev Container, run `npm ci`, `npm run typecheck:infra` and `node --test tests/dns-cutover.cjs`. These checks need no Cloudflare credentials. The last one tests cutover and recovery against mock inventories, not live enforcement.

For infrastructure work, use the existing [Pulumi Cloud stack](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod). Run `pulumi login https://api.pulumi.com` if needed after rebuilding the container. From `infra/`:

```shell
pulumi whoami --verbose --non-interactive
pulumi stack select thoemmi/thomasfreudenberg-com/prod --non-interactive
pulumi config get websiteHosting
pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs
```

**Production uses `websiteHosting: workers`.** The [post-cutover preview](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod/previews/ced173de-3be1-431a-a0ba-88dbfb356e11) showed nine unchanged resources. Restore the private stack configuration in a fresh checkout. The [project default](Pulumi.yaml) `turnstile` omits DNS. Never reuse that stage, `adopt` or `github-pages` on the managed stack. To preview another [stage](hosting.ts), use a private encrypted config copy with `--config-file`; `--config` persists changes.

Follow the [cutover and rollback runbook](../docs/dns-cutover.md) one approved stage at a time. Compare every preview with live inventory, including identities and protection flags. Stop on unexpected changes:

- Pulumi discovers the account, zone and Analytics site from `domainName`. Discovery does not restore state. Never recreate the stack or repeat the imports. Keep browser RUM off on the protected [Analytics site](web-analytics.ts): automatic mode with `enabled: false`.
- Only the apex gets a Custom Domain. Keep the protected www record and both [redirects](website-rules.ts) intact when switching its address.
- The [legacy routes](legacy-routes.ts) for apex and wildcard subdomain `/blog/*` must still point to `redirects`. Pulumi reads but never manages them.

## Credentials and state

Use the shared `pulumi-thomasfreudenberg-com` token, not a Wrangler or GitHub deployment credential. The environment variable `CLOUDFLARE_API_TOKEN` overrides encrypted `cloudflare:apiToken`. To set or rotate the latter, use the hidden prompt from `infra/`:

```shell
pulumi config set cloudflare:apiToken --secret --stack thoemmi/thomasfreudenberg-com/prod
```

Keep the token in a password manager and verify its expiry and scope before use. The baseline below excludes the temporary rollback permissions:

- Owning account only: Turnstile Edit, Account Settings Read, Workers Metadata Read-Only.
- Website zone only: Zone, Analytics, DNS and Workers Routes Read; WAF and Single Redirect Read/Edit. Ruleset dry runs require write access. Review [temporary write permissions](../docs/dns-cutover.md#permissions-for-cutover-and-recovery) separately.

Keep local stack configuration and backups outside Git with private permissions (directories `0700`, files `0600`). Before risky changes, export the current stack with `pulumi stack export --file <private-path>` without `--show-secrets`. Restoring a snapshot requires separate approval and a check against current state and live resources. Restoring state does not restore DNS.

## Handoff and ownership

Match both protected widgets to their public keys and exact hostnames before deploying. Use a single row of stack outputs per Worker:

| Target | Public build key | Exact Worker hostname | Worker-only secret |
| --- | --- | --- | --- |
| Preview | `turnstileSiteKey` | `turnstileHostname` | `turnstileSecretKey` |
| Production | `productionTurnstileSiteKey` | `productionTurnstileHostname` | `productionTurnstileSecretKey` |

Only the production public key goes into the [GitHub repository variable](../README.md#website-deployment) `TURNSTILE_SITE_KEY`. Rebuild after a site key change. Keep `commentHostname` on workers.dev and `domainName` on the apex. The Worker must check `TURNSTILE_HOSTNAME` exactly because the widget allowlist also permits descendants.

For rotation, pipe the matching `TURNSTILE_SECRET_KEY` and `TURNSTILE_HOSTNAME` as JSON directly into `wrangler versions upload --secrets-file /dev/stdin` from the repository root. Select `--config wrangler.production.jsonc` for production. Keep secrets out of logs, command arguments and files. Verify all six GitHub and both Turnstile bindings and unchanged traffic before approving deployment of the exact version. Do not stage with `wrangler secret put` or `bulk`: they deploy immediately.

## Comment edge rule acceptance

The [Free-plan rule](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability) covers `/api/comments` on **all proxied hosts and methods**, not workers.dev. It counts ten requests per ten seconds per IP and Cloudflare location, with a ten-second block. Enforcement is approximate. Never activate the rule solely for a test.

After approved activation, use a proxied host serving the Worker without a redirect:

1. Verify `GET /api/comments` returns 405 with `Allow: POST`. GET bypasses the Worker limiter, Turnstile and GitHub.
2. Send at most 20 GETs in ten seconds from one IP and location. Stop at the first 429. Check the Ray ID and rule attribution in Cloudflare.
3. Wait at least ten seconds and verify 405 returns. Leave acceptance open if the cause or recovery is unclear.
