# Website DNS cutover and rollback

**Proposal only.** Keep GitHub Pages live. No import, permission change, deployment, DNS change or rollback is authorized by this runbook.

## Proposed maintenance limits

- Agree a staffed 60-minute window in UTC with the owner available for approvals. Complete preparation before the window. Start a host switch only if its full five-minute allowance fits in the first 30 minutes. Reserve the remaining 30 minutes for verification and recovery.
- Start a separate five-minute timer **before** detaching each host's Pages records. Include the binding operation, approvals, DNS, TLS and the corresponding HTTPS probe. Do not start the apex until www passes. If the timer expires without a healthy host, stop and request recovery. Five minutes is a decision threshold, not an outage guarantee.
- Stop immediately on a failed operation, unexpected ownership, wrong destination or redirect loop. Re-read state and show the owner the exact recovery steps for approval. Do not wait out the timer or roll back automatically.
- Keep Pages, its domain association and the fallback commit available for at least 48 hours after acceptance. Retirement needs separate approval.

## Prepare the release before the window

These are separate approval steps. DNS still points to GitHub Pages throughout.

1. **Keep the fallback intact.** [Draft PR #615](https://github.com/thoemmi/thomasfreudenberg.com/pull/615) targets `main`, created at the Pages commit below. Keep live `gh-pages` untouched. Before integration, recheck both branch tips, the PR diff and Validate on its final head. Keep deployment disabled for now.
2. **Prepare the site.** Review the default `turnstile` stage first. Only the protected production widget for the apex may be created. Leave the existing preview widget and `commentHostname` intact. After separate approval and provisioning, verify both [widget handoffs](../infra/README.md#handoff-and-ownership) before `adopt` and `pages`. Verify RUM is off in Cloudflare and in delivered pages before publication.
3. **Recheck the private Worker.** The December 24 bootstrap created `thomasfreudenberg-com` using [the production Wrangler config](../wrangler.production.jsonc). Verify the active version, log settings, six GitHub and two Turnstile bindings (`GITHUB_BASE_BRANCH=main`, exact apex hostname), and continued absence of workers.dev, version URLs, routes and domains. Do not repeat initial provisioning. Finalize and approve the [privacy draft](../_pages/privacy.md) before publishing.
4. **Review the GitHub artifact before approving publication.** Recheck the protected `production` Environment and [deployment credentials](../README.md#website-deployment-prepared-disabled): token expiry, scope limited to the production Worker, and public Turnstile key. After final preview acceptance and explicit approval, enable `WEBSITE_DEPLOYMENT_ENABLED` **before** the approved squash merge into `main`: only a push to `main` triggers the workflow. Leave the protected job pending. In a clean checkout of that run's commit, unpack its `website.tar.gz` at the repository root **without rebuilding**. In the Dev Container, set `TURNSTILE_SITE_KEY` to the independently verified public apex key and run `bundle exec ruby tests/comment-form.rb`. Stop on any mismatch.
5. **Publish without switching DNS.** Only after artifact acceptance and separate approval, release the protected job. Verify the active version, assets, bindings and lack of public hostnames. Changing the default branch is separate. A real production submission must wait for the apex to serve this Worker; the workers.dev widget cannot validate that handoff.

## Recovery target

Rechecked December 24, 2026 against GitHub Pages, the branch tip and build, the Cloudflare API and Pulumi state. Repeat immediately before any change, including recovery.

- Keep GitHub Pages enabled: `gh-pages` at `514947bc63e5d30ae53e14a76797ba46b09db488`, path `/`, legacy build `built`, custom domain and `CNAME` file `thomasfreudenberg.com`. Keep the [domain association](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) and existing TLS settings. Neither `master` nor the new `main` is the fallback.
- Only these **five proxied A records**, TTL Auto (API `1`), are in scope. No website AAAA or CNAME record was found. Compare authenticated origin values, not the public proxy IPs. Leave mail, verification records, other names, DNSSEC and nameservers alone.

| Host | Exact Pages addresses (one record each) | Target on Worker `thomasfreudenberg-com` |
| --- | --- | --- |
| `www.thomasfreudenberg.com` | `185.199.109.153` | `website-www-domain`; edge 308 to apex |
| `thomasfreudenberg.com` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | `website-apex-domain`; canonical site |

Keep `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*` on `redirects`. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) can run before the Custom Domain, so the preview alone cannot prove production ASPX behavior. These routes are read-only checks, never Pulumi resources. Stop if a preview proposes any route operation. Retiring them requires separate approval.

## Go or no-go

1. Freeze concurrent releases. Save the current Pages configuration/build, DNS record IDs and fields, domains, routes, rules, TLS status and active Worker version IDs privately. Back up the encrypted `thoemmi/thomasfreudenberg-com/prod` stack without `--show-secrets`. Check for pending operations, drift and conflicting hostnames. Run the `github-pages` check below.
2. Use the [stage table](../infra/hosting.ts) below. `websiteHosting` selects one desired state, not an automatic migration. The default `turnstile` stage omits DNS, domains and rules and retains the current RUM setting. Never return to it after DNS adoption. The old `github-pages` stage combines DNS imports with RSS and RUM changes; do not use it for adoption or rollback. Stop if a redirect or rate-limit entrypoint already exists.
3. With a fresh encrypted backup and separate approvals, preview `adopt`: only the five protected A records. Then `pages` removes the import options and proposes RUM deactivation if still outstanding. Approve this separately and verify a clean `pages` preview before the window. Keep RUM off on recovery.
4. Verify the shared Pulumi credential [in both directions](#permissions-for-cutover-and-recovery). Do not extend the deployment token.
5. Accept the exact release candidate on the preview address, production privacy settings and release artifact. Verify the production Worker version, apex Turnstile configuration, GitHub App bindings and intended `main` PR base. Recheck that only the production Worker uses counter namespace `110232`, distinct from preview `110231`. The preview-only widget and service are not production targets.
6. For each stage, review `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` against the fresh inventory. Stop on any unrelated diff. Get explicit approval for each destructive step. Never bundle RUM changes or unrelated imports into a DNS operation.

## Permissions for cutover and recovery

**Only the inventory grant is active.** For subsequent approved changes, edit `pulumi-thomasfreudenberg-com` in place under [User API tokens](https://dash.cloudflare.com/profile/api-tokens). Do not edit the GitHub deployment token, create a token, rotate its value or grant token administration. Compare the summary before each save and obtain approval for that stage only.

Keep the [existing selectors and conditions](cloudflare-token-read-extension-2026-11-28.md#pre-save-dashboard-comparison): just the account owning the zone and just `thomasfreudenberg.com`, no IP or start restriction, expiry `2027-02-20T22:59:59Z`. Preserve Turnstile Edit and Account Settings Read; preserve Zone, Analytics, DNS and Workers Routes reads and the current WAF and Single Redirect grants. Stop on any mismatch. The token cannot read its full policy; do not replace it from a partial API response.

| When | Change from baseline | When to remove it |
| --- | --- | --- |
| Inventory before cutover | **Workers Metadata Read-Only** applied and verified December 24 at Workers product scope in this account. This includes settings, logs and traces of all Workers, not source or secret values. No additional write permission for the `adopt` preview. | Retain only the read access needed for managed domains. |
| Separately approved beacon deactivation (`pages`) | Temporarily elevate Account Settings to [Write](https://developers.cloudflare.com/api/rum/site-info/methods/update/) (Edit). This is broader than Analytics. | Restore Read after verifying RUM is off and the `pages` preview is clean. Recovery keeps RUM off. |
| Before releasing any DNS protection | In the **website zone only**, elevate DNS and Workers Routes to Write. In the **account**, verify the exact Workers grant for both directions below. | After the agreed recovery period or verified rollback, restore DNS and Workers Routes Read and remove temporary Workers write access. Recheck reads and preview. |

[DNS deletion](https://developers.cloudflare.com/api/dns/records/methods/delete/) and [restoration](https://developers.cloudflare.com/api/dns/records/methods/create/) require DNS Write. Zone grants cover more than the five records and can affect the two legacy routes. Leave all unrelated records and both routes untouched.

[Cloudflare's Workers guide](https://developers.cloudflare.com/workers/authorization/workers/#routes-and-custom-domains) requires Workers Routes Write for Custom Domains and excludes per-Worker roles. Both [attach](https://developers.cloudflare.com/api/workers/domains/methods/update/) and [detach](https://developers.cloudflare.com/api/workers/domains/methods/delete/) list legacy Workers Scripts Write. **Do not assume Editor covers recovery**: the detach API omits Editor. If the legacy grant is unavailable or maps only to Editor, stop and review Workers Admin separately. It would allow creating and deleting Workers across the account. Do not select it automatically.

### Before saving and after each approved change

1. If the user-token editor lacks Metadata Read-Only, stop before saving. [Workers Scripts Read](https://developers.cloudflare.com/workers/authorization/workers/#legacy-workers-permissions) also exposes source code and needs separate approval.
2. With the encrypted **Pulumi** credential, verify the same active token ID, expiry, account and zone. Repeat the two [provider lookups](../infra/worker-domains.ts) with complete pagination: [list Worker scripts](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/list/) must return exactly one `thomasfreudenberg-com` with `has_assets: true`; [list domains](https://developers.cloudflare.com/api/workers/domains/methods/list/) filtered by zone must succeed, with neither website hostname attached before cutover. A 403 is not an empty inventory.
3. Recheck DNS, legacy routes, both rule entrypoints, widgets and Analytics, then run the current-stage preview. The initial `turnstile` preview should report five unchanged resources. It skips both Worker lookups, so a clean preview alone does not establish access. Neither GETs nor Wrangler prove write or recovery rights. Never probe with a live write.

## Proposed sequence

Run `node --test tests/dns-cutover.cjs` in the Dev Container before the window. The offline test uses mocked Cloudflare inventories. Each stage below is a separate reviewed Pulumi operation. Do not skip stages, parallelize operations or use a blanket stack update to fix a failed step. For each release, verify protection on the exact resources before and after the operation. Only the next detach may delete them.

| `websiteHosting` | Only permitted change | Gate before continuing |
| --- | --- | --- |
| `redirects` | Create RSS 301 first and www 308 in the same entrypoint | `redirects` probe still sees Pages on the apex |
| `release-www-dns` | Unprotect `website-www` only | Verify production service, assets and apex widget |
| `detach-www` | Delete that one A record | No conflicting DNS or binding remains at www |
| `www-worker` | Create protected `website-www-domain` | Service, managed DNS, HTTPS certificate and `redirects` probe |
| `rate-limit` | Create only the approved zone-wide [edge rule](../infra/README.md#comment-edge-rule-acceptance) | Verify scope and activation before exposing comments |
| `release-apex-dns` | Unprotect `website-apex-108` through `website-apex-111` only | www still serves the expected redirect |
| `detach-apex` | Delete those four A records | No conflicting DNS or binding remains at the apex |
| `workers` | Create protected `website-apex-domain` | Service/version, managed DNS, HTTPS certificate and `workers` probe |

[Custom Domains manage DNS and certificates](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Never add a competing A or CNAME. The detached interval can interrupt service; do not assume [atomic DNS propagation](https://developers.cloudflare.com/dns/manage-dns-records/how-to/batch-record-changes/). A 308 alone cannot prove www attachment because the edge rule also works over Pages.

Stop at any failed gate. Check the full URL matrix, both legacy routes, search, avatars and headers. Verify rate-limit recovery and an approved comment through PR creation separately. Record UTC times, versions and results. Keep Pages and its branch available throughout the agreed fallback period; disabling it is a separate decision.

## Stop and recover

For wrong service, TLS failure, redirect loop, persistent 5xx or failed acceptance, freeze further changes and re-read actual state. Do not blindly retry a partially completed update. For a later code-only regression with healthy routing, prefer a known-good [Worker version](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) after checking binding compatibility. This does not undo DNS or rules. The first release has no earlier production version.

1. Reconfirm Pages is built and still claims the apex. If disabled, restore and verify the [Pages target](baseline-2026-08-08.md#github-pages-target) before pointing DNS at it. If unavailable, stop and escalate.
2. Recover only changed hosts, **apex first**. For an attached domain, apply the corresponding `release-…-domain` stage to remove [protection](https://www.pulumi.com/docs/iac/concepts/resources/options/protect/) separately. Then detach it and verify its managed DNS is gone. If the binding was never created, skip its release and detach. Never repeat a DNS deletion to enter recovery.
3. Before restoring, compare live DNS IDs with Pulumi state. A surviving A record must still be tracked under its original logical name. Stop on stale state, pending operations, orphaned records, unknown ownership or unexpected values. The restore stages declare the original protected A records **without import**. Accept only creates for missing records and renewed protection on survivors; no replacements or other changes.

| Scope | Separate steps, in order | Verify |
| --- | --- | --- |
| Apex if attached | `release-apex-domain` → `detach-apex` | No apex binding or residual addresses |
| Apex DNS if changed | `restore-apex` | Four proxied A records; `redirects` probe |
| Edge limit if active | `release-rate-limit` → `www-worker` | Only the new limit removed; www binding unchanged |
| www if attached | `release-www-domain` → `detach-www` | No www binding or residual addresses |
| www DNS if changed | `restore-www` | One proxied A; `redirects` probe |
| Redirects if active | `release-redirects` → `pages` | Only the new entrypoint removed; `github-pages` probe |

After a partial DNS deletion, go directly to the affected restore stage. If only protection was released, return to the preceding protected stage. Verify all five origin values and both legacy routes, then record a clean `pages` preview. Restoring a Pulumi state file does not restore DNS. Do not re-enable the browser beacon, undo comment PRs or touch the legacy Worker. Record any deviation from the snapshot; cached permanent redirects can outlive a rollback.

## Read-only checks

Run from the repository root in the Dev Container. [The probe](../tests/hosting.cjs) uses GET only, without credentials or following redirects. Set `TURNSTILE_SITE_KEY` to the expected **public** key for `local` and `workers`. Both check the rendered widget, indexing headers and obvious beacon scripts. These checks do not prove widget authorization, DNS ownership, rate-limit enforcement or submission.

The deployment build runs `node tests/hosting.cjs local` after `npm test` and before packaging. It exercises ten requests against the local production Worker and skips the three Cloudflare redirects. The following manual commands make 13 real HTTPS requests each:

| Command | Apex | www article with query | Old RSS with query | GET comments |
| --- | --- | --- | --- | --- |
| `node tests/hosting.cjs github-pages` | Pages | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs redirects` | Pages | 308, query kept | Both 301 directly to apex feed, query dropped | 404 |
| `node tests/hosting.cjs workers` | Worker with comment form and widget | 308, query kept | Both 301 directly to apex feed, query dropped | 405, `Allow: POST` |

The probe also checks the historical ASPX target (Pages: octet-stream; Worker: HTML), CSS, feed, sitemap, robots, direct `/404.html` (200) and a missing URL (404). If the baseline changes, review the difference before relying on these expectations.
