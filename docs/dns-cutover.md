# Website DNS cutover and rollback

## Production cutover on December 31, 2026

**Cloudflare took over the apex at 15:52:48 UTC (16:52:48 CET).** [Pulumi update 12](https://app.pulumi.com/thoemmi/thomasfreudenberg-com/prod/updates/12) attached `thomasfreudenberg.com` to `thomasfreudenberg-com` after the four Pages A records were removed. The [deployment](https://github.com/thoemmi/thomasfreudenberg.com/actions/runs/52988365307/job/164070144251) of `main` commit `edeefb1` (Worker version `faf8beb2-c134-479d-8b8d-2808c490bb07`) preceded the traffic switch.

- **15:52:53 UTC:** HTTPS and all 13 [Worker probes](#read-only-checks) passed, including the www 308 and both RSS 301s. All 283 canonical URLs subsequently passed. The comment rate limit blocked excess requests and recovered.
- **16:00–16:02 UTC:** A real production comment created [PR #619](https://github.com/thoemmi/thomasfreudenberg.com/pull/619) against `main`. It was closed without merging, completing acceptance.
- **16:06 UTC:** GitHub's default branch changed from `master` to `main`. Branch tips, Pages settings and the production Worker version were unchanged. All 13 probes passed again.

**Rollback:** Keep [GitHub Pages](#recovery-target), its domain association and `gh-pages` at `514947b` available for at least 48 hours after acceptance, through **January 2, 2027, 16:02 UTC**. [Recovery](#stop-and-recover) and retirement each require explicit approval. Changing the default branch does not switch traffic back.

## Agreed maintenance limits

- **Window: December 31, 2026, 15:36:53–16:36:53 UTC.** The first 30 minutes were for switching hosts, the remaining 30 for verification and recovery.
- Start one five-minute timer before changing the www A record and a fresh one before detaching the apex records. Include approvals, DNS, the apex binding where applicable, TLS and the HTTPS probe. Do not start the apex until www passes. If a timer expires without a healthy host, stop and request recovery. Five minutes is a decision threshold, not an outage guarantee.
- Stop immediately on a failed operation, unexpected ownership, wrong destination or redirect loop. Re-read state and show the owner the exact recovery steps for approval. Do not wait out the timer or roll back automatically.
- Keep Pages, its domain association and the fallback commit available for at least 48 hours after acceptance. Retirement needs separate approval.

## First release checklist (completed)

These checks applied when Pages still served the site. Do not repeat them for [routine deployments](../README.md#website-deployment).

1. **Confirm the candidate.** After an approved push of the final changes, check [PR #615](https://github.com/thoemmi/thomasfreudenberg.com/pull/615) against `main`. Record both SHAs and require green Validate on the final PR head. Compare with accepted preview `860db06`; repeat preview acceptance if release inputs changed. Confirm `main` and Pages still match the [fallback](#recovery-target).
2. **Check the targets.** Require `websiteHosting: pages`, RUM off in the API and HTML, and the [production key](../infra/README.md#handoff-and-ownership) in GitHub. Keep `commentHostname` on preview. Check the [deployment token](../README.md#website-deployment) scope and expiry, `production` restricted to `main`, reviewer `thoemmi` and no administrator bypass. Record the private Worker version and settings; do not provision it again.
3. **Owner approval: enable the workflow.** Pause other pushes to `main`. Set the repository variable `WEBSITE_DEPLOYMENT_ENABLED=true` and verify it **before** merging. Setting it alone does not start [Deploy website](../.github/workflows/deploy.yml).
4. **Owner approval: squash-merge #615.** Recheck both SHAs, mark the PR ready and squash only the reviewed head into `main`. The push starts the build. Record the new `main` SHA and run ID. Require a successful build and a **waiting** `deploy` job. Do not approve it yet.
5. **Inspect the actual artifact.** Match the run to the squash SHA and [download the uploaded artifact](https://github.blog/changelog/2023-12-14-github-actions-artifacts-v4-is-now-generally-available/) by ID for that attempt. In a clean checkout of that SHA, unpack `website.tar.gz` at the root **without rebuilding**. Check `_site`, the Worker bundle and source map. In the Dev Container, set `TURNSTILE_SITE_KEY` to the independently verified public apex key and run `bundle exec ruby tests/comment-form.rb`. If the one-day artifact expires, rerun the full workflow and review the new artifact.
6. **Owner approval: deploy privately.** Only after the artifact passes and `main` still matches, `thoemmi` selects [Review deployments → production → Approve and deploy](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) on that run. Verify Wrangler deployed that artifact to `thomasfreudenberg-com`, the logs disclose no credentials, and the new version has assets, six GitHub and two Turnstile bindings (`GITHUB_BASE_BRANCH=main`, exact apex hostname). Require no workers.dev, version URLs, routes or domains.
7. **Stop before public traffic.** Check [script settings](https://developers.cloudflare.com/api/workers/legacy/scripts/settings/methods/get/) against the [privacy statement](../_pages/privacy.md): logs on, invocation logs off, 100% tracing, query redaction, no Logpush, exports or tail consumers. Confirm retention and quota; check missing settings in the dashboard read-only. Verify successful and failed traces with synthetic preview data. Only then request separate approval for the [cutover window](#go-or-no-go). Test a real production comment only after the apex serves the Worker; verify its PR targets `main`.

On a changed candidate, failed check or unresolved setting, stop and keep Pages live. Reject a mismatched pending deployment. Changing the repository variable is not a way to cancel an existing run.

## Recovery target

Pages source, branch tip, build and custom domain rechecked after the default branch change on December 31, 2026. Recheck Pages, the Cloudflare inventory and Pulumi state immediately before recovery.

- Keep GitHub Pages enabled: `gh-pages` at `514947bc63e5d30ae53e14a76797ba46b09db488`, path `/`, legacy build `built`, custom domain and `CNAME` file `thomasfreudenberg.com`. Keep the [domain association](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) and existing TLS settings: Cloudflare enforces HTTPS, GitHub Pages `https_enforced` is `false`, and `_config.yml` uses `https://thomasfreudenberg.com`. Neither `master` nor the new `main` is the fallback.
- The Pages fallback uses **five proxied A records**, TTL Auto (API `1`). Compare authenticated origin values, not the public proxy IPs. Leave mail, verification records, other names, DNSSEC and nameservers alone.

| Host | Exact Pages addresses (one record each) | Live configuration |
| --- | --- | --- |
| `www.thomasfreudenberg.com` | `185.199.109.153` | `website-www` at `192.0.2.1`, proxied, TTL Auto; redirect at the edge. |
| `thomasfreudenberg.com` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | `website-apex-domain` on Worker `thomasfreudenberg-com` |

Keep `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*` on `redirects`. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) can run before the Custom Domain, so the preview alone cannot prove production ASPX behavior. These routes are read-only checks, never Pulumi resources. Stop if a preview proposes any route operation. Retiring them requires separate approval.

## Go or no-go

The following checks describe the original Pages-to-Worker transition. The live stack is now at `websiteHosting: workers`. For rollback, start with [Stop and recover](#stop-and-recover).

1. Freeze concurrent releases. Save the current Pages configuration/build, DNS record IDs and fields, domains, routes, rules, TLS status and active Worker version IDs privately. Back up the encrypted `thoemmi/thomasfreudenberg-com/prod` stack without `--show-secrets`. Check for pending operations, drift and conflicting hostnames.
2. Confirm `websiteHosting: pages` in the actual `prod` configuration before cutover. The five Pages A records are already managed and protected in state. Do not use the project default `turnstile` (omits DNS), `adopt` (would replace all five) or historical `github-pages` (mixes imports and rule changes). Stop if either rule entrypoint already exists.
3. Keep browser analytics off, including on rollback. With Account Settings **Read**, verify the [existing site's](https://developers.cloudflare.com/api/rum/site-info/methods/get/) `auto_install: true` and `ruleset.enabled: false`. Require ten unchanged resources in the `pages` preview and a passing [pages probe](#read-only-checks). Do not repeat the beacon update or elevate account permissions for it.
4. Verify the shared Pulumi credential [in both directions](#permissions-for-cutover-and-recovery). Do not extend the deployment token.
5. Accept the exact release candidate on the preview address, production privacy settings and release artifact. Verify the production Worker version, apex Turnstile configuration, GitHub App bindings and intended `main` PR base. Recheck that only the production Worker uses counter namespace `110232`, distinct from preview `110231`. The preview-only widget and service are not production targets.
6. For each stage, review `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` against the fresh inventory. Stop on any unrelated diff. Get explicit approval for each destructive step. Never bundle RUM changes or unrelated imports into a DNS operation.

## Permissions for cutover and recovery

The temporary grants for recovery are DNS Write and Workers Routes Write in the website zone and Workers Scripts Write in the owning account. After the fallback period or a verified rollback, obtain approval to restore the baseline and recheck the preview.

For each approved change, edit `pulumi-thomasfreudenberg-com` in place under [User API tokens](https://dash.cloudflare.com/profile/api-tokens). Do not edit the GitHub deployment token, create a token, rotate its value or grant token administration. Compare the summary before each save and obtain approval for that stage only.

Keep the existing selectors and conditions: just the account owning the zone and just `thomasfreudenberg.com`, no IP or start restriction, expiry `2027-02-20T22:59:59Z`. The baseline is Turnstile Edit, Account Settings Read and Workers Metadata Read-Only in that account; Zone, Analytics, DNS and Workers Routes Read plus the existing WAF and Single Redirect grants in that zone. Stop on any mismatch. The token cannot read its full policy; do not replace it from a partial API response.

| When | Change from baseline | When to remove it |
| --- | --- | --- |
| Inventory before cutover | **Workers Metadata Read-Only** applied and verified December 24 at Workers product scope in this account. This includes settings, logs and traces of all Workers, not source or secret values. | Retain only the read access needed for managed domains. |
| Before updating www | Elevate DNS to Write in the **website zone only** for the in-place change and recovery. | Restore DNS Read after the recovery period or verified rollback. |
| Before releasing apex DNS protection | Elevate Workers Routes to Write in the **website zone only** and verify the exact account Workers grant for both directions below. The www redirect needs neither grant. | After the recovery period or verified rollback, restore Workers Routes Read and remove temporary Workers write access. Recheck reads and preview. |

Both www updates and apex [DNS deletion](https://developers.cloudflare.com/api/dns/records/methods/delete/) and [restoration](https://developers.cloudflare.com/api/dns/records/methods/create/) require DNS Write. Zone grants cover more than the five records and can affect the two legacy routes. Leave all unrelated records and both routes untouched.

[Cloudflare's Workers guide](https://developers.cloudflare.com/workers/authorization/workers/#routes-and-custom-domains) requires Workers Routes Write for Custom Domains and excludes per-Worker roles. Both [attach](https://developers.cloudflare.com/api/workers/domains/methods/update/) and [detach](https://developers.cloudflare.com/api/workers/domains/methods/delete/) list legacy Workers Scripts Write. **Do not assume Editor covers recovery**: the detach API omits Editor. If the legacy grant is unavailable or maps only to Editor, stop and review Workers Admin separately. It would allow creating and deleting Workers across the account. Do not select it automatically.

### Before saving and after each approved change

1. If the user-token editor lacks Metadata Read-Only, stop before saving. [Workers Scripts Read](https://developers.cloudflare.com/workers/authorization/workers/#legacy-workers-permissions) also exposes source code and needs separate approval.
2. With the encrypted **Pulumi** credential, verify the same active token ID, expiry, account and zone. Repeat the two [provider lookups](../infra/worker-domains.ts) with complete pagination: [list Worker scripts](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/list/) must return exactly one `thomasfreudenberg-com` with `has_assets: true`; [list domains](https://developers.cloudflare.com/api/workers/domains/methods/list/) filtered by zone must succeed, with neither website hostname attached before cutover. A 403 is not an empty inventory.
3. Recheck DNS, legacy routes, both rule entrypoints, widgets and Analytics, then run the current-stage preview. Neither GETs nor Wrangler prove write or recovery rights. Never probe with a live write.

## Completed cutover sequence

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

1. Reconfirm Pages is built and still claims the apex. If disabled, restore and verify the [Pages target](#recovery-target) before pointing DNS at it. If unavailable, stop and escalate.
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

All phases reject a Cloudflare Web Analytics beacon on any checked HTML page, including 404s. The probe explicitly requests HTML: the default `Accept: */*` can hide the script. Before publication, also check a fresh browser session on the home page, an article and a 404 for [the beacon script and `/cdn-cgi/rum` requests](https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/), including when leaving the page. A passing HTML probe alone does not establish that RUM is disabled.

The deployment build runs `node tests/hosting.cjs local` after `npm test` and before packaging. It exercises ten requests against the local production Worker and skips the three Cloudflare redirects. The following manual commands make 13 real HTTPS requests each:

| Command | Apex | www article with query | Old RSS with query | GET comments |
| --- | --- | --- | --- | --- |
| `node tests/hosting.cjs pages` | Pages (full rollback) | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs redirects` | Pages | 308, query kept | Both 301 directly to apex feed, query dropped | 404 |
| `node tests/hosting.cjs workers` | Worker with comment form and widget | 308, query kept | Both 301 directly to apex feed, query dropped | 405, `Allow: POST` |

The probe also checks the historical ASPX target (Pages: octet-stream; Worker: HTML), CSS, feed, sitemap, robots, direct `/404.html` (200) and a missing URL (404). If the baseline changes, review the difference before relying on these expectations.
