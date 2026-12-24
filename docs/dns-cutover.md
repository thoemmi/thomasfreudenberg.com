# Website DNS cutover and rollback

**No cutover scheduled.** Keep GitHub Pages live. No import, permission change, deployment, DNS change or rollback is authorized by this runbook.

## Agreed maintenance limits

- **Duration: 60 minutes. Date and start time: still open.** Schedule in UTC after preparation, with the owner available for approvals. Start a host switch only if its full five-minute allowance fits in the first 30 minutes. Reserve the remaining 30 minutes for verification and recovery.
- Start one five-minute timer before changing the www A record and a fresh one before detaching the apex records. Include approvals, DNS, the apex binding where applicable, TLS and the HTTPS probe. Do not start the apex until www passes. If a timer expires without a healthy host, stop and request recovery. Five minutes is a decision threshold, not an outage guarantee.
- Stop immediately on a failed operation, unexpected ownership, wrong destination or redirect loop. Re-read state and show the owner the exact recovery steps for approval. Do not wait out the timer or roll back automatically.
- Keep Pages, its domain association and the fallback commit available for at least 48 hours after acceptance. Retirement needs separate approval.

## Prepare the release before the window

These are separate approval steps. DNS still points to GitHub Pages throughout.

1. **Keep the fallback intact.** [Draft PR #615](https://github.com/thoemmi/thomasfreudenberg.com/pull/615) targets `main`, created at the Pages commit below. Keep live `gh-pages` untouched. Before integration, recheck both branch tips, the PR diff and Validate on its final head. Keep deployment disabled for now.
2. **Prepare the site.** Start at `websiteHosting: pages` and verify the [widget handoffs](../infra/README.md#handoff-and-ownership). Only the apex serves the production form. Keep `commentHostname` on the preview address. Verify RUM is off in Cloudflare and in delivered pages before publication.
3. **Recheck the private Worker.** The December 24 bootstrap created `thomasfreudenberg-com` using [the production Wrangler config](../wrangler.production.jsonc). Verify the active version, log settings, six GitHub and two Turnstile bindings (`GITHUB_BASE_BRANCH=main`, exact apex hostname), and continued absence of workers.dev, version URLs, routes and domains. Do not repeat initial provisioning. Finalize and approve the [privacy draft](../_pages/privacy.md) before publishing.
4. **Review the GitHub artifact before approving publication.** Recheck the protected `production` Environment and [deployment credentials](../README.md#website-deployment-prepared-disabled): token expiry, scope limited to the production Worker, and public Turnstile key. After final preview acceptance and explicit approval, enable `WEBSITE_DEPLOYMENT_ENABLED` **before** the approved squash merge into `main`: only a push to `main` triggers the workflow. Leave the protected job pending. In a clean checkout of that run's commit, unpack its `website.tar.gz` at the repository root **without rebuilding**. In the Dev Container, set `TURNSTILE_SITE_KEY` to the independently verified public apex key and run `bundle exec ruby tests/comment-form.rb`. Stop on any mismatch.
5. **Publish without switching DNS.** Only after artifact acceptance and separate approval, release the protected job. Verify the active version, assets, bindings and lack of public hostnames. Changing the default branch is separate. A real production submission must wait for the apex to serve this Worker; the workers.dev widget cannot validate that handoff.
6. **Verify diagnostics before DNS cutover.** Compare [script settings](https://developers.cloudflare.com/api/workers/legacy/scripts/settings/methods/get/) with Wrangler: Workers Logs on, invocation logs off, tracing on at 100% (`head_sampling_rate: 1`), query strings redacted, no Logpush, export destinations or tail consumers. Use synthetic data in preview to check a successful trace and a controlled failure, including URL paths, query redaction and error fields. Confirm retention and remaining account quota. For missing or null settings check the dashboard read-only. Stop on any mismatch or unresolved setting.

## Recovery target

Rechecked December 24, 2026 against GitHub Pages, the branch tip and build, the Cloudflare API and Pulumi state. Repeat immediately before any change, including recovery.

- Keep GitHub Pages enabled: `gh-pages` at `514947bc63e5d30ae53e14a76797ba46b09db488`, path `/`, legacy build `built`, custom domain and `CNAME` file `thomasfreudenberg.com`. Keep the [domain association](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) and existing TLS settings. Neither `master` nor the new `main` is the fallback.
- Only these **five proxied A records**, TTL Auto (API `1`), are in scope. No website AAAA or CNAME record was found. Compare authenticated origin values, not the public proxy IPs. Leave mail, verification records, other names, DNSSEC and nameservers alone.

| Host | Exact Pages addresses (one record each) | Target after cutover |
| --- | --- | --- |
| `www.thomasfreudenberg.com` | `185.199.109.153` | Keep `website-www` proxied, TTL Auto. Change only the address to `192.0.2.1`; redirect at the edge. |
| `thomasfreudenberg.com` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | `website-apex-domain` on Worker `thomasfreudenberg-com` |

Keep `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*` on `redirects`. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) can run before the Custom Domain, so the preview alone cannot prove production ASPX behavior. These routes are read-only checks, never Pulumi resources. Stop if a preview proposes any route operation. Retiring them requires separate approval.

## Go or no-go

1. Freeze concurrent releases. Save the current Pages configuration/build, DNS record IDs and fields, domains, routes, rules, TLS status and active Worker version IDs privately. Back up the encrypted `thoemmi/thomasfreudenberg-com/prod` stack without `--show-secrets`. Check for pending operations, drift and conflicting hostnames. Run the `github-pages` check below.
2. Confirm `websiteHosting: pages` in the actual `prod` configuration before the beacon change. The five protected Pages A records are already managed (stack v5). Do not use the project default `turnstile` (omits DNS), `adopt` (would replace all five) or historical `github-pages` (mixes imports and rule changes). Stop if either rule entrypoint already exists.
3. Follow the [temporary permission procedure](#temporary-beacon-permission) for RUM. Require a clean `pages` preview and passing `pages` probe before the window. Keep RUM off on recovery.
4. Verify the shared Pulumi credential [in both directions](#permissions-for-cutover-and-recovery). Do not extend the deployment token.
5. Accept the exact release candidate on the preview address, production privacy settings and release artifact. Verify the production Worker version, apex Turnstile configuration, GitHub App bindings and intended `main` PR base. Recheck that only the production Worker uses counter namespace `110232`, distinct from preview `110231`. The preview-only widget and service are not production targets.
6. For each stage, review `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` against the fresh inventory. Stop on any unrelated diff. Get explicit approval for each destructive step. Never bundle RUM changes or unrelated imports into a DNS operation.

## Permissions for cutover and recovery

For each approved change, edit `pulumi-thomasfreudenberg-com` in place under [User API tokens](https://dash.cloudflare.com/profile/api-tokens). Do not edit the GitHub deployment token, create a token, rotate its value or grant token administration. Compare the summary before each save and obtain approval for that stage only.

Keep the [existing selectors and conditions](cloudflare-token-read-extension-2026-11-28.md#pre-save-dashboard-comparison): just the account owning the zone and just `thomasfreudenberg.com`, no IP or start restriction, expiry `2027-02-20T22:59:59Z`. The baseline is Turnstile Edit, Account Settings Read and Workers Metadata Read-Only in that account; Zone, Analytics, DNS and Workers Routes Read plus the existing WAF and Single Redirect grants in that zone. Stop on any mismatch. The token cannot read its full policy; do not replace it from a partial API response.

| When | Change from baseline | When to remove it |
| --- | --- | --- |
| Inventory before cutover | **Workers Metadata Read-Only** applied and verified December 24 at Workers product scope in this account. This includes settings, logs and traces of all Workers, not source or secret values. | Retain only the read access needed for managed domains. |
| [Beacon deactivation](#temporary-beacon-permission) (`pages`) | Only Account Settings: Read → Edit in the existing account. | Restore the previous Read access immediately after the operation or on abort. |
| Before updating www | Elevate DNS to Write in the **website zone only** for the in-place change and recovery. | Restore DNS Read after the recovery period or verified rollback. |
| Before releasing apex DNS protection | Elevate Workers Routes to Write in the **website zone only** and verify the exact account Workers grant for both directions below. The www redirect needs neither grant. | After the recovery period or verified rollback, restore Workers Routes Read and remove temporary Workers write access. Recheck reads and preview. |

Both www updates and apex [DNS deletion](https://developers.cloudflare.com/api/dns/records/methods/delete/) and [restoration](https://developers.cloudflare.com/api/dns/records/methods/create/) require DNS Write. Zone grants cover more than the five records and can affect the two legacy routes. Leave all unrelated records and both routes untouched.

[Cloudflare's Workers guide](https://developers.cloudflare.com/workers/authorization/workers/#routes-and-custom-domains) requires Workers Routes Write for Custom Domains and excludes per-Worker roles. Both [attach](https://developers.cloudflare.com/api/workers/domains/methods/update/) and [detach](https://developers.cloudflare.com/api/workers/domains/methods/delete/) list legacy Workers Scripts Write. **Do not assume Editor covers recovery**: the detach API omits Editor. If the legacy grant is unavailable or maps only to Editor, stop and review Workers Admin separately. It would allow creating and deleting Workers across the account. Do not select it automatically.

### Temporary beacon permission

1. **Prepare without saving.** Compare the existing token's Dashboard summary and JSON with the baseline above. In the existing account policy, add only **Account Settings Edit** (API: [Account Settings Write](https://developers.cloudflare.com/api/rum/site-info/methods/update/)). Preserve [Read for discovery](https://developers.cloudflare.com/api/rum/site-info/methods/list/) if listed separately. Keep every zone permission, including Analytics Read, unchanged. [This grant also covers account resources, membership and features](https://developers.cloudflare.com/fundamentals/api/reference/permissions/); it cannot be limited to this beacon.
2. **Limit the time window.** Obtain approval for the temporary elevation and its immediate reversal before saving. Wait until the operator is ready for the separately approved RUM change. Recheck the token and inventory below. The only acceptable `pages` preview is nine unchanged and one in-place update to protected `website-analytics`: `enabled: true → false`, keeping `autoInstall: true` and `lite: false`. Never use a write to test access.
3. **Restore Read even on failure.** As soon as the operation finishes or is cancelled, remove only the temporary Edit access. Compare the restored policy with the original summary. Do not retain Edit for troubleshooting or browser checks. If restoration fails, stop and notify the owner immediately.
4. **Verify with Read.** Repeat the token and inventory checks. After success, require [the same site's](https://developers.cloudflare.com/api/rum/site-info/methods/get/) `auto_install: true` and `ruleset.enabled: false`, ten unchanged resources and the [HTML and browser checks](#read-only-checks). On failure, verify actual state before any new approval.

### Before saving and after each approved change

1. If the user-token editor lacks Metadata Read-Only, stop before saving. [Workers Scripts Read](https://developers.cloudflare.com/workers/authorization/workers/#legacy-workers-permissions) also exposes source code and needs separate approval.
2. With the encrypted **Pulumi** credential, verify the same active token ID, expiry, account and zone. Repeat the two [provider lookups](../infra/worker-domains.ts) with complete pagination: [list Worker scripts](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/list/) must return exactly one `thomasfreudenberg-com` with `has_assets: true`; [list domains](https://developers.cloudflare.com/api/workers/domains/methods/list/) filtered by zone must succeed, with neither website hostname attached before cutover. A 403 is not an empty inventory.
3. Recheck DNS, legacy routes, both rule entrypoints, widgets and Analytics, then run the current-stage preview. Neither GETs nor Wrangler prove write or recovery rights. Never probe with a live write.

## Proposed sequence

Run `node --test tests/dns-cutover.cjs` in the Dev Container before the window. The offline test uses mocked Cloudflare inventories. Each stage below is a separate reviewed Pulumi operation. Do not skip stages, parallelize operations or use a blanket stack update to fix a failed step. Check protection before and after every operation. Only the apex DNS records, apex binding and rulesets have explicit release steps. Never release `website-www`.

| `websiteHosting` | Only permitted change | Gate before continuing |
| --- | --- | --- |
| `redirects` | Create RSS 301 first and www 308 in the same entrypoint; leave DNS on Pages | `redirects` probe: both feed redirects, www path and query preserved, apex on Pages |
| `www-redirect` | Update only `website-www` from `185.199.109.153` to `192.0.2.1` | Same record ID, proxy, TTL and protection; no www binding. Verify TLS and repeat the `redirects` probe. |
| `rate-limit` | Create only the approved zone-wide [edge rule](../infra/README.md#comment-edge-rule-acceptance) | Verify scope and activation before exposing comments |
| `release-apex-dns` | Unprotect `website-apex-108` through `website-apex-111` only | Verify production service, assets, apex widget and working www redirect |
| `detach-apex` | Delete those four A records | No conflicting DNS or binding remains at the apex |
| `workers` | Create protected `website-apex-domain` | Service/version, managed DNS, HTTPS certificate and `workers` probe |

For www, use [Cloudflare’s proxied placeholder](https://developers.cloudflare.com/fundamentals/manage-domains/manage-subdomains/#redirect-a-subdomain-to-the-apex-domain). It cannot serve requests itself. Pulumi checks the live redirect rules before switching away from Pages. Stop on any proposed replacement, deletion or new binding for `www`. A 308 works over either address: confirm the origin through the authenticated DNS inventory as well.

Only the apex gets a [Custom Domain with managed DNS and certificate](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Never add a competing A or CNAME. The detached interval can interrupt apex service; do not assume [atomic DNS propagation](https://developers.cloudflare.com/dns/manage-dns-records/how-to/batch-record-changes/).

Stop at any failed gate. Check the full URL matrix, both legacy routes, search, avatars and headers. Verify rate-limit recovery and an approved comment through PR creation separately. Record UTC times, versions and results. Keep Pages and its branch available throughout the agreed fallback period; disabling it is a separate decision.

## Stop and recover

For wrong service, TLS failure, redirect loop, persistent 5xx or failed acceptance, freeze further changes and re-read actual state. Do not blindly retry a partially completed update. For a later code-only regression with healthy routing, prefer a known-good [Worker version](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) after checking binding compatibility. This does not undo DNS or rules. The first release has no earlier production version.

1. Reconfirm Pages is built and still claims the apex. If disabled, restore and verify the [Pages target](baseline-2026-08-08.md#github-pages-target) before pointing DNS at it. If unavailable, stop and escalate.
2. Recover only changed hosts, **apex first**. If the apex binding exists, remove its [protection](https://www.pulumi.com/docs/iac/concepts/resources/options/protect/) separately, then detach it and verify its managed DNS is gone. If it was never created, skip those two steps. Never repeat a DNS deletion to enter recovery.
3. Compare live DNS IDs with Pulumi state. Stop on stale state, pending operations, orphaned records, unknown ownership or unexpected values. Restore **without import**: recreate only missing apex addresses and renew protection on survivors. For www, require the original protected record and ID; only an in-place address update is allowed. Keep redirects active until the Pages address is verified.

| Scope | Separate steps, in order | Verify |
| --- | --- | --- |
| Apex if attached | `release-apex-domain` → `detach-apex` | No apex binding or residual addresses |
| Apex DNS if changed | `restore-apex` | Four proxied A records; `redirects` probe |
| Edge limit if active | `release-rate-limit` → `www-redirect` | Only the new limit removed; protected www placeholder unchanged |
| www DNS if changed | `restore-www` | `website-www` back to `185.199.109.153`, same ID, proxied, TTL Auto; `redirects` probe |
| Redirects if active | `release-redirects` → `pages` | Only the new entrypoint removed; `pages` probe |

After a partial apex deletion, go directly to `restore-apex`. If only protection was released, return to the preceding protected stage. Verify all five origin values and both legacy routes, then record a clean `pages` preview. Restoring a Pulumi state file does not restore DNS. Do not re-enable the browser beacon, undo comment PRs or touch the legacy Worker. Record any deviation from the snapshot; cached permanent redirects can outlive a rollback.

## Read-only checks

Run from the repository root in the Dev Container. [The probe](../tests/hosting.cjs) uses GET only, without credentials or following redirects. Set `TURNSTILE_SITE_KEY` to the expected **public** key for `local` and `workers`. Both check the rendered widget and indexing headers. These checks do not prove widget authorization, DNS ownership, rate-limit enforcement or submission.

The `github-pages` baseline reports Cloudflare Web Analytics scripts without failing. From `pages` onwards, including rollback and the local build, a beacon on any checked HTML page (even a 404) fails the probe. The probe explicitly requests HTML: the default `Accept: */*` can hide the script. Before publication, also check a fresh browser session on the home page, an article and a 404 for [the beacon script and `/cdn-cgi/rum` requests](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/), including when leaving the page. A passing HTML probe alone does not establish that RUM is disabled.

The deployment build runs `node tests/hosting.cjs local` after `npm test` and before packaging. It exercises ten requests against the local production Worker and skips the three Cloudflare redirects. The following manual commands make 13 real HTTPS requests each:

| Command | Apex | www article with query | Old RSS with query | GET comments |
| --- | --- | --- | --- | --- |
| `node tests/hosting.cjs github-pages` | Pages (baseline) | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs pages` | Pages after RUM deactivation | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs redirects` | Pages | 308, query kept | Both 301 directly to apex feed, query dropped | 404 |
| `node tests/hosting.cjs workers` | Worker with comment form and widget | 308, query kept | Both 301 directly to apex feed, query dropped | 405, `Allow: POST` |

The probe also checks the historical ASPX target (Pages: octet-stream; Worker: HTML), CSS, feed, sitemap, robots, direct `/404.html` (200) and a missing URL (404). If the baseline changes, review the difference before relying on these expectations.
