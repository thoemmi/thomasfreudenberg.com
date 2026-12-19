# Website infrastructure

This is the Pulumi TypeScript project `thomasfreudenberg-com`. One Cloudflare provider and one shared credential serve protected Turnstile, adopted Web Analytics, staged DNS or Custom Domains, redirects and legacy-route declarations. Account, zone, and Analytics site IDs are discovered from the configured domain. The prepared configuration requests global browser-RUM deactivation in the existing protected Analytics site; it does not delete the site or collected data. [Pulumi update 3](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod/updates/3) created the protected preview widget on December 13. Only the preview build and Worker use this widget. DNS and legacy routes remain unadopted; no ruleset, Custom Domain or production change was applied.

## Local validation

Run inside the Dev Container, from the repository root:

```shell
npm ci
npm run typecheck:infra
```

The `infra` npm workspace shares the root lockfile and container-local `node_modules` volume. `npm test` includes static infrastructure typechecking, not Pulumi execution or deployment tests. The complete `infra/` directory is excluded from Jekyll output. No cloud login or credential is needed for typechecking.

Pulumi CLI/SDK are pinned to [3.277.0](https://github.com/pulumi/pulumi/releases/tag/v3.277.0), with Cloudflare provider [6.24.0](https://github.com/pulumi/pulumi-cloudflare/releases/tag/v6.24.0): the current stable releases verified on November 21, 2026. Use current stable, mutually compatible releases when introducing or deliberately updating tooling, and keep exact versions/checksums rather than floating `latest` dependencies. Node.js 24 and TypeScript 6 remain unchanged. The SDK update removes the Arborist dependency tree and its 19 additional moderate audit entries. The separate Wrangler/Markdown-lint update and scoped KaTeX override described in the [root guide](../README.md#validation) also clear the remaining tooling entries. No broad `npm audit fix` was used. The optional `protobufjs` version-warning install script is explicitly denied; required existing build scripts retain their pinned allowlist. Typechecking is not security or deployment acceptance.

## Personal backend and prepared stack

On November 21, 2026, authenticated as personal user `thoemmi` and created [the `prod` stack](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod) using the default Pulumi Cloud secrets provider. Initial read-only checks confirmed zero resources, no update history, and empty configuration. The subsequent credential preparation below verified encrypted local configuration and decryption, without creating resources.

From `infra/` inside the Dev Container, verify the login and select the existing stack:

```shell
pulumi whoami --verbose --non-interactive
pulumi stack select thoemmi/thomasfreudenberg-com/prod --non-interactive
pulumi stack --non-interactive
```

If the container no longer has credentials, first use `pulumi login https://api.pulumi.com` and complete the browser login. A container browser callback may need temporary loopback-only port forwarding; close it afterward. Do not paste tokens into chat or command arguments. The current CLI credentials are outside the checkout under `/home/vscode/.pulumi`, with directory/file permissions `0700`/`0600`; they are not mounted persistently by the Dev Container configuration, so a rebuild requires a new login. This local login does not configure GitHub Actions credentials or an infrastructure workflow.

## Shared Cloudflare credential

Supply one user API token to the entire program. `CLOUDFLARE_API_TOKEN` from the runtime environment takes precedence; otherwise the program reads encrypted standard provider configuration `cloudflare:apiToken`. Both paths explicitly mark the value secret and pass it to the same provider. There is no fallback to the former project-specific `cloudflareApiToken` or `webAnalyticsApiToken` keys, and no credential is generated automatically.

For local use, enter the value once through the hidden prompt from `infra/` inside the Dev Container:

```shell
pulumi config set cloudflare:apiToken --secret --stack thoemmi/thomasfreudenberg-com/prod
```

Alternatively, a future GitHub Actions infrastructure workflow can supply `CLOUDFLARE_API_TOKEN` from its secret store without a Pulumi config command or interactive prompt. No workflow or CI secret is provisioned here. Do not put a real token in Docker arguments, `containerEnv`, `remoteEnv`, shell history, chat, or the configuration example. Container paths do not exist in the normal host terminal; run Pulumi inside the Dev Container.

The shared credential needs these permissions for discovery and the current preview:

- Account: Turnstile Edit, restricted to the intended account.
- Account: Account Settings Read, restricted to that same account, for Analytics discovery/import reads. This also reads other account settings.
- Zone: Zone Read, restricted to `thomasfreudenberg.com`, for domain/account discovery.

The [approved and verified inventory read extension](../docs/cloudflare-token-read-extension-2026-11-28.md) adds only DNS Read, Workers Routes Read, Zone WAF Read, and Single Redirect/Dynamic URL Redirects Read in that same zone. It was saved after action-time confirmation on November 28. The unchanged encrypted token now reads DNS/routes/rulesets successfully, with existing grants, expiry and conditions preserved. Token metadata remains 403; do not grant API Tokens Read/Write to bypass that restriction. No secret replacement or Pulumi configuration update was needed.

On November 30, the user approved adding only Zone Analytics Read in the same website zone. The existing token now reads HTTP-404 counts grouped by hostname/path through GraphQL, without rotation or additional collection. Referrer fields are not available to this Free zone's general HTTP datasets; more token permissions would not establish access to those fields.

Ruleset server-side validation uses Cloudflare's nonpersisting `POST /rulesets?dry_run=true`, which requires the actual operation's write rights. After explicit action-time confirmation on November 29, the existing shared token gained Zone WAF Edit and Single Redirect Edit (API: Dynamic URL Redirects Write) only for `thomasfreudenberg.com`. All prior grants, selectors, expiry and conditions remain unchanged; no rotation or Pulumi credential update was needed. Both direct dry runs and provider previews now pass without diagnostics. These rights also allow actual rule changes, but no apply/activation is authorized. Token-management access remains denied; never substitute Wrangler credentials or broaden permissions silently. See [nonpersisting validation](https://developers.cloudflare.com/ruleset-engine/rulesets-api/dry-run/), [Cloudflare token compatibility](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/), [zone discovery](https://www.pulumi.com/registry/packages/cloudflare/api-docs/getzones/), and [Analytics discovery](https://www.pulumi.com/registry/packages/cloudflare/api-docs/getwebanalyticssites/).

The user created the shared token `pulumi-thomasfreudenberg-com`, stored it as encrypted `cloudflare:apiToken`, and rotated it twice after earlier values appeared in browser observations. Its actual combined account/zone policy was verified before the final rotation. After the user's final replacement, CLI/API-only checks confirm active status, the expected token ID/expiration, successful discovery, and the same preview result. The replacement was not printed, no browser query was made, and no environment credential overrides the encrypted entry. Further checks must not inspect the one-time Secret display. The two old token policies and encrypted legacy entries remain unchanged; removing those local entries or revoking old tokens still requires explicit cleanup approval. See [the shared-credential report](../docs/shared-cloudflare-preview-2026-11-22.md); earlier evidence is in [the Turnstile report](../docs/turnstile-readiness-2026-11-21.md) and [the two-provider Analytics preview report](../docs/web-analytics-import-preview-2026-11-22.md).

Keep a private encrypted-file backup or save the shared token in a password manager, including its expiration. Ignored local stack configuration must remain `0600`; a fresh checkout needs that configuration restored or the credential supplied securely at runtime. No encrypted resource-state restore has been verified. This management credential is not a widget secret: the widget will provide its public sitekey and secret Siteverify key only after a separately approved deployment.

## Configuration and reviewed preview

The project targets the personal Pulumi Cloud backend. `Pulumi.yaml` supplies versioned defaults for the existing zone name `thomasfreudenberg.com`, the explicitly reviewed comment hostname `thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev`, and `websiteHosting: github-pages`. A fresh stack needs no manual domain, hostname, account, zone, or site ID entry for these reviewed targets. Deliberate stack overrides remain possible. The user explicitly retained the apex as canonical on November 29, 2026; no stack override or activation followed.

`websiteHosting` accepts only `github-pages` or `workers`. The default declares the five protected existing A records for later adoption. The alternative declares protected Custom Domains for Apex and www targeting the separate future production Worker named after this project, `thomasfreudenberg-com`; Wrangler must publish that Worker first. No A records are declared in that mode because Custom Domains own their DNS. This is not a complete cutover procedure: releasing/replacing any adopted protected A records needs a separate reviewed DNS transition, and binding both hostnames chooses no redirect direction. Current rights suffice for preview, not actual Custom Domain provisioning; the shared token's domain list returns 403, and no Worker write permission was added. Keep the real stack on the default until separately approved.

Both modes declare only the existing `${domainName}/blog/*` and `*.${domainName}/blog/*` routes to the legacy `redirects` Worker. `legacy-routes.ts` discovers their exact IDs, validates unique patterns/targets and rejects a capped inventory before protected import declarations. It does not manage that Worker's code/bindings or unrelated routes. Confirm exclusive route ownership before separately approved adoption, then remove the one-time import options. No Wrangler route declarations were added; preserving the old routing does not authorize its later removal or retargeting.

Both hosting modes declare a protected Single Redirect entrypoint in `website-rules.ts`: HTTP 301 from `/blog/rss.aspx` on the apex or www to the HTTPS apex `/feed.xml`, matching path case-insensitively and discarding obsolete query parameters. This edge rule runs before the retained `/blog/*` Worker routes; a static `_redirects` entry in the new site alone would not cover that routing. No other ASPX path or hostname is matched. The feed rule comes first, so www feed requests avoid a second redirect.

Workers mode adds the existing 308 www-to-apex rule with raw path/original query preservation to that same entrypoint, plus a separate protected rate-limit entrypoint for `/api/comments` across all proxied hostnames and HTTP methods. The latter uses IP plus Cloudflare location, ten requests per ten seconds, a ten-second block, and counts without origin/cache exclusion. It is approximate rather than global. The form already handles Cloudflare's default 429 without parsing its body. Fresh inventory found neither target entrypoint; repeat that check and review/import any newly existing entrypoint rather than replacing it or the unrelated managed rulesets. Single Redirects terminate matched requests before rate limiting; requests followed to the apex are counted there. Both hosting-mode previews and both exact redirect-ruleset dry runs pass on November 30; actual deployment/enforcement remains unverified and unapproved. See [Single Redirect settings](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/settings/), [Free-plan limits](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability), and [nonpersisting validation](https://developers.cloudflare.com/ruleset-engine/rulesets-api/dry-run/).

The program first lists zones by domain name and requires exactly one exact match. Its account/zone IDs feed the Analytics lookup, which requires one existing site whose `ruleset.zoneTag` matches that zone. Returned IDs are syntax-checked; missing/ambiguous results or the 1,000-item provider inventory cap fail before managed declarations. There is no arbitrary first-result or manual-ID fallback and no Zone resource. Discovery alone does not adopt cloud resources: the selected stack must already contain the reviewed protected Analytics identity/provider. A fresh or empty stack must restore/import it before any normal apply. Reject every Analytics create/delete/replace or update beyond the reviewed RUM `enabled: true` to `false` change rather than treating discovery as creation protection.

The November 21 preview was Turnstile-only; see [the historical report](../docs/pulumi-preview-2026-11-21.md). November 22's approved adoption succeeded but left an Analytics output-state mismatch. The separately approved November 28 state-only correction resolved it: before DNS preparation, normal preview reported one widget create and three unchanged resources, without an Analytics update/replacement. Nothing from that preview is approved for application. See [the correction result](../docs/analytics-state-correction-2026-11-28.md) and [historical adoption report](../docs/analytics-state-import-2026-11-22.md).

Before a later preview or separately approved deployment:

1. Verify the personal Pulumi Cloud login and select the existing `thoemmi/thomasfreudenberg-com/prod` stack inside the Dev Container. Verify the protected adopted Analytics resource's site/account/zone/provider identity in state. Do not recreate the stack or copy the example over existing configuration. Review target defaults and any overrides.
2. Verify the existing shared credential, its restrictions and expiration. Preserve the old encrypted credentials until cleanup is explicitly approved; do not reuse Wrangler's OAuth credential.
3. Repeat the paginated Turnstile API inventory using that credential. Match the existing widget against the stack's site key and preview hostname. Stop on any mismatch; do not import or recreate it.
4. Run `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` and review every operation and identity. Secret display remains disabled. Expect the stack, provider and widget to stay unchanged. The December 13 default preview proposes only the Analytics `enabled: true` to `false` update, five DNS imports, two legacy-route imports and the feed-redirect ruleset creation. Neither `--target` nor `--exclude` removed the imports in the pre-provisioning previews. Reject unexpected operations or diagnostics. Keep `protect: true` on all critical resources. Neither hosting mode is approved for application. The program never declares Worker code/bindings. Do not run `pulumi up`, refresh, another import, destroy, Wrangler uploads, or activation commands as part of preparation. Test an alternative mode only with a private encrypted configuration copy and `--config-file`; preview's `--config` option saves overrides to the real configuration. Before any later apply, separately review the write permissions needed for Analytics deactivation; do not broaden the shared token during preparation.

The project schema supplies three nonsecret defaults. Invalid hosting selection, invalid hostname syntax or a missing shared credential fails before provider construction; invalid/ambiguous discovered identities fail before widget/Analytics declarations. Real stack configuration and `.pulumi/` exports are ignored by Git; ignored files still need private local permissions. The pinned SDK marks the widget's `secret` output secret, and the exported asynchronous handoff is additionally wrapped with `pulumi.secret`. Do not use plaintext stack outputs or decrypted state exports in chat, logs, or Git.

The widget uses Managed mode with `no_clearance`, world region, and no Enterprise-only bot-fight/offlabel options. `protect: true` prevents accidental Pulumi deletion/replacement; it does not prevent direct deletion through Cloudflare. Removing protection or rotating the secret requires a deliberate later operation.

Cloudflare's [hostname allowlist](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/) also accepts descendants of each configured hostname. It does not provide exact-host enforcement. Keep the Worker's existing exact `TURNSTILE_HOSTNAME` check and review the hostname before deployment.

## Comment edge rule acceptance

The [Free plan](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability) permits one rule and no host or method filter. The December 13 [dry run](https://developers.cloudflare.com/ruleset-engine/rulesets-api/dry-run/) confirmed capacity, not enforcement. A test subdomain can be a probe target, **not** an activation boundary. The direct `workers.dev` preview is outside the zone. Do not switch to `workers` just for this test: that preview also proposes production domains, redirects, route imports and an Analytics update.

Activation and live verification are deferred to production cutover. After separate approval for zone-wide activation, recheck quota and scope, and use an approved proxied hostname in the zone serving the Worker without a redirect:

1. Establish that `GET /api/comments` returns 405 with `Allow: POST`. The Worker rejects GET before its own limiter, Turnstile or GitHub.
2. With the edge rule active, send a bounded burst from one IP and Cloudflare location (at most 20 GETs within ten seconds). Stop at the first [429](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-429/). Check the Ray ID and rule attribution in Cloudflare where available. Do not assume the eleventh request is blocked.
3. Wait at least ten seconds after blocking, then verify 405 returns. If the baseline, attribution or recovery is unclear, leave acceptance open.

## Adopted Web Analytics: browser RUM deactivation prepared

On November 29, 2026, the user approved preparing global browser-RUM deactivation without a consent dialog, superseding the original EU-inclusion choice. The existing automatic Analytics site was adopted through the explicitly approved CLI state import, without changing Cloudflare. Automatic identity discovery remains; old ignored metadata entries are unused, and no Zone is managed. Do not repeat the import against the populated stack or recreate the site.

`web-analytics.ts` now declares the protected adopted resource with `autoInstall: true`, `enabled: false`, and `lite: false`, using the shared provider. [Cloudflare's API](https://developers.cloudflare.com/api/resources/rum/subresources/site_info/methods/update/) and the pinned SDK specify that the RUM `enabled` switch only works with automatic mode; keeping `autoInstall: true` and setting `enabled: false` disables RUM globally rather than selecting manual installation. The retained EU-inclusion value is inactive while RUM is disabled. No manual beacon is added, no new logging/statistics service is introduced, and no historical data is deleted. This source change has not been applied to Cloudflare; verify the real setting and page delivery after separate approval before claiming live deactivation.

The one-time import option remains removed: retaining ACCOUNT/SITE after CLI adoption compares differently from the provider's canonical SITE ID and requests another import/replacement. No state ID was edited, and no policy input was dropped. An intentional `enabled` update must not be confused with the historical state-mismatch repair below.

The [November 29 deactivation preview](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod/previews/d6f42514-da64-41dc-bd71-2a9d0c61650a) passes without diagnostics: update1 Analytics (`enabled: true` to `false` only), import7 (DNS5/routes2), create1 widget, same2 (provider/stack), with no deletions/replacements. Only the default hosting mode was rechecked for this change; both modes call the same Analytics declaration. This is a preview, not an executed update/import/create. Before/after encrypted state-export and local stack-config hashes verify no persisted change; the adopted identity and protection remain intact.

The adoption preserved enabled/lite in inputs, but omitted them from output state and retained null replacements in secret-bearing raw-state metadata. The bridge plans against output-derived state, so equal old/new inputs were insufficient. The separately approved November 28 correction seeded the reviewed output values and let provider Read regenerate the delta, without a Cloudflare write. No ignored fields, legacy diff suppression, policy removal, provider fork, or added permission was used.

Exactly enabled/lite/raw-state-delta changed semantically; provider credential ciphertexts were re-encrypted without changing their value. The full persisted state matched the reviewed candidate, with intact encryption, identity, inputs, protection, and unrelated data. The November 28 correction's ordinary non-refreshing preview reported create1/same3: Analytics, provider, and stack unchanged; the widget was proposed only. Its GET checks confirmed unchanged Analytics configuration and zero widgets. See [the execution report](../docs/analytics-state-correction-2026-11-28.md) and [prior repair review](../docs/analytics-state-repair-review-2026-11-22.md).

Private encrypted before/after snapshots of the three-resource correction are retained under the ignored `.pulumi/analytics-repair-2026-11-28-w13rQV/` directory, with 0700/0600 permissions. No decrypted candidate file was written. Do not replay the correction or use the older empty pre-import snapshot as current recovery state. Any recovery or further state repair requires fresh review and explicit approval, including concurrency/identity guards and secret-preserving serialization. A clean ordinary preview never authorizes normal apply or Turnstile provisioning.

## Remaining resource inventory

The December 19, 2026 read-only check supersedes the [initial inventory](../docs/cloudflare-resource-inventory-2026-11-28.md). The protected Analytics site and the preview Turnstile widget already match the stack by identity. Neither needs another import. The only Workers are `redirects` and the preview service. No website Custom Domains, Page Rules or entrypoints for Single Redirects or rate limiting were found.

| Existing Cloudflare resources | GitHub Pages mode | Workers mode |
| --- | --- | --- |
| Four apex A records and one www A record (all proxied, TTL 1) | Five possible imports with unchanged values | No A-record imports. Review the DNS transition before binding either Custom Domain. |
| Apex and wildcard subdomain `/blog/*` routes to `redirects` | Two possible imports | Same two possible imports |

These are candidates, not an instruction to import. If the five records are adopted first, their deletion protection requires a separate transition before switching modes. Confirm no other deployment manages the legacy routes before adopting them. An ordinary update is not an import-only step: even the default mode also proposes the feed redirect and RUM deactivation.

Keep Worker code/assets/bindings Wrangler-owned and preserve the legacy production redirect service. Do not adopt the zone, unrelated DNS, or an unreviewed whole ruleset. The canonical apex and Free-plan zone-wide path scope are explicitly chosen. The [edge rule](#comment-edge-rule-acceptance) remains inactive until the approved cutover.

## Handoff and ownership

Use the public `turnstileSiteKey` output for the preview build's `turnstile.site_key`. The public `turnstileHostname` must match the serving hostname and the Worker's `TURNSTILE_HOSTNAME`. The default Jekyll configuration remains unchanged and renders no widget today.

At cutover, first confirm the widget is configured for the production hostname. Hand off only its public site key to the [deployment build](../README.md#website-deployment-prepared-disabled) as the GitHub Actions repository variable `TURNSTILE_SITE_KEY`. Do not copy the current preview-only configuration. Regular builds do not read Pulumi state. A site key change requires a new website build.

`turnstileSecretKey` is a secret stack output, not a client-side value. For the preview, the secret and hostname were piped as JSON to `wrangler versions upload --secrets-file /dev/stdin` in the Dev Container. The temporary upload configuration required all six existing GitHub secrets as well as both Turnstile bindings. Verify the resulting version and unchanged traffic before deploying the exact version ID. Do not use `wrangler secret put`/`bulk` for staging: they deploy immediately.

Pulumi owns the widget and its encrypted state. Wrangler owns Worker bindings/secrets, code, and static-asset versions; normal article/comment builds must not run Pulumi. Rotation must coordinate the widget secret, Pulumi state, and Wrangler binding deliberately; it is not implemented by recreating this protected widget.

Pulumi Cloud provides state history. Before later infrastructure changes, an additional state export may be kept in a private ignored `.pulumi/` directory, preserving secret encryption and never using `--show-secrets`. A backup is sensitive and restoring it is a separately reviewed recovery action, not a normal deployment step.
