# Website infrastructure

This is the Pulumi TypeScript project `thomasfreudenberg-com`. One Cloudflare provider and one shared credential serve protected Turnstile, adopted Web Analytics, staged DNS or Custom Domains, and legacy-route declarations. Account, zone, and Analytics site IDs are discovered from the configured domain. Default preview proposes five existing DNS imports, two existing route imports and one widget create, with stack/provider/Analytics unchanged. Neither DNS nor legacy routes are adopted, no Custom Domain or widget is provisioned, and no normal apply is approved. Website resources, production and preview behavior remain unchanged.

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

Ruleset server-side validation uses Cloudflare's nonpersisting `POST /rulesets?dry_run=true`, which requires the actual operation's write rights. After explicit action-time confirmation on November 29, the existing shared token gained Zone WAF Edit and Single Redirect Edit (API: Dynamic URL Redirects Write) only for `thomasfreudenberg.com`. All prior grants, selectors, expiry and conditions remain unchanged; no rotation or Pulumi credential update was needed. Both direct dry runs and provider previews now pass without diagnostics. These rights also allow actual rule changes, but no apply/activation is authorized. Token-management access remains denied; never substitute Wrangler credentials or broaden permissions silently. See [nonpersisting validation](https://developers.cloudflare.com/ruleset-engine/rulesets-api/dry-run/), [Cloudflare token compatibility](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/), [zone discovery](https://www.pulumi.com/registry/packages/cloudflare/api-docs/getzones/), and [Analytics discovery](https://www.pulumi.com/registry/packages/cloudflare/api-docs/getwebanalyticssites/).

The user created the shared token `pulumi-thomasfreudenberg-com`, stored it as encrypted `cloudflare:apiToken`, and rotated it twice after earlier values appeared in browser observations. Its actual combined account/zone policy was verified before the final rotation. After the user's final replacement, CLI/API-only checks confirm active status, the expected token ID/expiration, successful discovery, and the same preview result. The replacement was not printed, no browser query was made, and no environment credential overrides the encrypted entry. Further checks must not inspect the one-time Secret display. The two old token policies and encrypted legacy entries remain unchanged; removing those local entries or revoking old tokens still requires explicit cleanup approval. See [the shared-credential report](../docs/shared-cloudflare-preview-2026-11-22.md); earlier evidence is in [the Turnstile report](../docs/turnstile-readiness-2026-11-21.md) and [the two-provider Analytics preview report](../docs/web-analytics-import-preview-2026-11-22.md).

Keep a private encrypted-file backup or save the shared token in a password manager, including its expiration. Ignored local stack configuration must remain `0600`; a fresh checkout needs that configuration restored or the credential supplied securely at runtime. No encrypted resource-state restore has been verified. This management credential is not a widget secret: the widget will provide its public sitekey and secret Siteverify key only after a separately approved deployment.

## Configuration and reviewed preview

The project targets the personal Pulumi Cloud backend. `Pulumi.yaml` supplies versioned defaults for the existing zone name `thomasfreudenberg.com`, the explicitly reviewed comment hostname `thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev`, and `websiteHosting: github-pages`. A fresh stack needs no manual domain, hostname, account, zone, or site ID entry for these reviewed targets. Deliberate stack overrides remain possible. The user explicitly retained the apex as canonical on November 29, 2026; no stack override or activation followed.

`websiteHosting` accepts only `github-pages` or `workers`. The default declares the five protected existing A records for later adoption. The alternative declares protected Custom Domains for Apex and www targeting the separate future production Worker named after this project, `thomasfreudenberg-com`; Wrangler must publish that Worker first. No A records are declared in that mode because Custom Domains own their DNS. This is not a complete cutover procedure: releasing/replacing any adopted protected A records needs a separate reviewed DNS transition, and binding both hostnames chooses no redirect direction. Current rights suffice for preview, not actual Custom Domain provisioning; the shared token's domain list returns 403, and no Worker write permission was added. Keep the real stack on the default until separately approved.

Both modes declare only the existing `${domainName}/blog/*` and `*.${domainName}/blog/*` routes to the legacy `redirects` Worker. `legacy-routes.ts` discovers their exact IDs, validates unique patterns/targets and rejects a capped inventory before protected import declarations. It does not manage that Worker's code/bindings or unrelated routes. Confirm exclusive route ownership before separately approved adoption, then remove the one-time import options. No Wrangler route declarations were added; preserving the old routing does not authorize its later removal or retargeting.

Workers mode also declares two protected zone entrypoints in `website-rules.ts`: a 308 redirect from www to the HTTPS apex with raw path/original query preservation, and the approved exact-path `/api/comments` rule across all proxied hostnames and HTTP methods. The latter uses IP plus Cloudflare location, ten requests per ten seconds, a ten-second block, and counts without origin/cache exclusion. It is approximate rather than global. The form already handles Cloudflare's default 429 without parsing its body. Fresh inventory found neither target entrypoint; repeat that check and review/import any newly existing entrypoint rather than replacing it or the unrelated managed rulesets. Single Redirects terminate matched www requests before rate limiting; requests followed to the apex are counted there. Server-side dry-run validation is accepted after the approved token extension; actual deployment/enforcement remains unverified and unapproved. See [Single Redirect settings](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/settings/), [Free-plan limits](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability), and [nonpersisting validation](https://developers.cloudflare.com/api/resources/rulesets/methods/create/).

The program first lists zones by domain name and requires exactly one exact match. Its account/zone IDs feed the Analytics lookup, which requires one existing site whose `ruleset.zoneTag` matches that zone. Returned IDs are syntax-checked; missing/ambiguous results or the 1,000-item provider inventory cap fail before managed declarations. There is no arbitrary first-result or manual-ID fallback and no Zone resource. Discovery alone does not adopt cloud resources: the selected stack must already contain the reviewed protected Analytics identity/provider. A fresh or empty stack must restore/import it before any normal apply. Reject every unexpected Analytics create/update/delete/replace rather than treating discovery as creation protection.

The November 21 preview was Turnstile-only; see [the historical report](../docs/pulumi-preview-2026-11-21.md). November 22's approved adoption succeeded but left an Analytics output-state mismatch. The separately approved November 28 state-only correction resolved it: before DNS preparation, normal preview reported one widget create and three unchanged resources, without an Analytics update/replacement. Nothing from that preview is approved for application. See [the correction result](../docs/analytics-state-correction-2026-11-28.md) and [historical adoption report](../docs/analytics-state-import-2026-11-22.md).

Before a later preview or separately approved deployment:

1. Verify the personal Pulumi Cloud login and select the existing `thoemmi/thomasfreudenberg-com/prod` stack inside the Dev Container. Verify the protected adopted Analytics resource's site/account/zone/provider identity in state. Do not recreate the stack or copy the example over existing configuration. Review target defaults and any overrides.
2. Verify the existing shared credential, its restrictions and expiration. Preserve the old encrypted credentials until cleanup is explicitly approved; do not reuse Wrangler's OAuth credential.
3. Repeat the paginated Turnstile API inventory using that credential. Earlier dashboard/API checks found zero widgets; repeat before provisioning. If the intended widget now exists, review importing it instead of duplicating it; its import identity is `ACCOUNT_ID/SITEKEY`.
4. Run `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` and review every operation and identity. Secret display remains disabled. Require Analytics/provider/stack unchanged. Default mode proposes five unchanged-value DNS imports, two unchanged legacy-route imports and the widget create; workers mode proposes the same two route imports plus two Custom Domains, two rulesets and the widget, without DNS imports. Both modes were verified without diagnostics; reject unexpected diagnostics or operations rather than accepting exit0 alone. All critical declarations must retain `protect: true`. Neither mode is approved for application. The program never declares Worker code/bindings. Do not run `pulumi up`, refresh, another import, destroy, Wrangler uploads, or activation commands as part of preparation. Test an alternative mode only with a private encrypted configuration copy and `--config-file`; preview's `--config` option saves overrides to the real configuration.

The project schema supplies three nonsecret defaults. Invalid hosting selection, invalid hostname syntax or a missing shared credential fails before provider construction; invalid/ambiguous discovered identities fail before widget/Analytics declarations. Real stack configuration and `.pulumi/` exports are ignored by Git; ignored files still need private local permissions. The pinned SDK marks the widget's `secret` output secret, and the exported asynchronous handoff is additionally wrapped with `pulumi.secret`. Do not use plaintext stack outputs or decrypted state exports in chat, logs, or Git.

The widget uses Managed mode with `no_clearance`, world region, and no Enterprise-only bot-fight/offlabel options. `protect: true` prevents accidental Pulumi deletion/replacement; it does not prevent direct deletion through Cloudflare. Removing protection or rotating the secret requires a deliberate later operation.

Cloudflare's [hostname allowlist](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/) also accepts descendants of each configured hostname. It does not provide exact-host enforcement. Keep the Worker's existing exact `TURNSTILE_HOSTNAME` check and review the hostname before deployment. The separate zone WAF rule still requires an owned test hostname and plan/quota review as documented in the [rate-limit report](../docs/rate-limit-readiness-2026-11-21.md).

## Adopted Web Analytics: normal preview accepted

The user chose EU inclusion (`lite: false`). The existing automatic Analytics site has now been adopted through the explicitly approved CLI state import, without changing Cloudflare. Automatic identity discovery remains; old ignored metadata entries are unused, and no Zone is managed. Do not repeat the import against the populated stack or recreate the site.

`web-analytics.ts` declares the protected adopted resource with `autoInstall: true`, `enabled: true`, and `lite: false`, using the shared provider. Its one-time import option is removed: retaining ACCOUNT/SITE after CLI adoption compares differently from the provider's canonical SITE ID and requests another import/replacement. No state ID was edited, and no policy input was dropped.

The adoption preserved enabled/lite in inputs, but omitted them from output state and retained null replacements in secret-bearing raw-state metadata. The bridge plans against output-derived state, so equal old/new inputs were insufficient. The separately approved November 28 correction seeded the reviewed output values and let provider Read regenerate the delta, without a Cloudflare write. No ignored fields, legacy diff suppression, policy removal, provider fork, or added permission was used.

Exactly enabled/lite/raw-state-delta changed semantically; provider credential ciphertexts were re-encrypted without changing their value. The full persisted state matches the reviewed candidate, with intact encryption, identity, inputs, protection, and unrelated data. Ordinary non-refreshing preview now reports create1/same3: Analytics, provider, and stack unchanged; the widget is proposed only. GET checks confirm unchanged Analytics configuration and zero widgets. See [the execution report](../docs/analytics-state-correction-2026-11-28.md) and [prior repair review](../docs/analytics-state-repair-review-2026-11-22.md).

Private encrypted before/after snapshots of the three-resource correction are retained under the ignored `.pulumi/analytics-repair-2026-11-28-w13rQV/` directory, with 0700/0600 permissions. No decrypted candidate file was written. Do not replay the correction or use the older empty pre-import snapshot as current recovery state. Any recovery or further state repair requires fresh review and explicit approval, including concurrency/identity guards and secret-preserving serialization. A clean ordinary preview never authorizes normal apply or Turnstile provisioning.

## Remaining resource inventory

The [initial November 28 inventory](../docs/cloudflare-resource-inventory-2026-11-28.md) verifies the two known Workers, zero custom domains/widgets/Page Rules, unchanged active versions, and the Free zone plan. After the separately approved token extension, DNS/routes/rulesets now return 200: four Apex/one www proxied A records, two legacy routes, and four managed rulesets. The two target phase entrypoints are explicitly absent (404/code10003). Complete the exact import/declaration assessment before managing these resources; successful read access does not authorize adoption, replacement, creation or activation. See [the access verification](../docs/cloudflare-token-read-extension-2026-11-28.md).

Keep Worker code/assets/bindings Wrangler-owned and preserve the legacy production redirect service. Do not adopt the zone, unrelated DNS, or an unreviewed whole ruleset. The canonical apex and Free-plan zone-wide path scope are explicitly chosen and server-side dry runs are accepted; an owned test hostname, fresh quota/identity review and application approval remain open.

## Handoff and ownership

After a later approved widget deployment, the public `turnstileSiteKey` output belongs in the intended build's `turnstile.site_key`; public `turnstileHostname` must match that build's serving hostname and the Worker's `TURNSTILE_HOSTNAME`. The default Jekyll configuration remains unchanged and renders no widget today.

`turnstileSecretKey` is a secret stack output, not a client-side value. Transfer it privately to the intended Worker's `TURNSTILE_SECRET_KEY` using Wrangler's nonactivating version workflow, without printing it or placing it in command arguments. Review the exact target/version and safe transfer mechanism at that time; no handoff script is added here. Verify all intended bindings on the resulting version, including existing GitHub secrets, and confirm active traffic is unchanged. `wrangler secret put`/`bulk` activate deployments and are not substitutes for that workflow. An upload, activation, and end-to-end verification are separate acceptance steps.

Pulumi owns the widget and its encrypted state. Wrangler owns Worker bindings/secrets, code, and static-asset versions; normal article/comment builds must not run Pulumi. Rotation must coordinate the widget secret, Pulumi state, and Wrangler binding deliberately; it is not implemented by recreating this protected widget.

Pulumi Cloud provides state history. Before later infrastructure changes, an additional state export may be kept in a private ignored `.pulumi/` directory, preserving secret encryption and never using `--show-secrets`. A backup is sensitive and restoring it is a separately reviewed recovery action, not a normal deployment step.
