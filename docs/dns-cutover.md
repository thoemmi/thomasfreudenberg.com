# Website DNS cutover and rollback

**Proposal only.** Keep GitHub Pages live. No import, permission change, deployment, DNS change or rollback is authorized by this runbook. Agree the window, maximum interruption and rollback authority before starting. Suggested limits: stop on the first failure, allow at most five minutes per host for convergence, retain the Pages fallback for at least 48 hours after acceptance.

## Recovery target

Rechecked December 19, 2026 against GitHub Pages, the branch tip and build, the Cloudflare API and Pulumi state. Repeat immediately before any change, including recovery.

- Keep GitHub Pages enabled: `gh-pages` at `514947bc63e5d30ae53e14a76797ba46b09db488`, path `/`, legacy build `built`, custom domain and `CNAME` file `thomasfreudenberg.com`. Keep the [domain association](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) and existing TLS settings. Neither `master` nor the new `main` is the fallback.
- Only these **five proxied A records**, TTL Auto (API `1`), are in scope. No website AAAA or CNAME record was found. Compare authenticated origin values, not the public proxy IPs. Leave mail, verification records, other names, DNSSEC and nameservers alone.

| Host | Exact Pages addresses (one record each) | Target on Worker `thomasfreudenberg-com` |
| --- | --- | --- |
| `www.thomasfreudenberg.com` | `185.199.109.153` | `website-www-domain`; edge 308 to apex |
| `thomasfreudenberg.com` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | `website-apex-domain`; canonical site |

Keep `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*` on `redirects`. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) can run before the Custom Domain, so the preview alone cannot prove production ASPX behavior. These routes are read-only checks, never Pulumi resources. Stop if a preview proposes any route operation. Retiring them requires separate approval.

## Go or no-go

1. Freeze concurrent releases. Save the current Pages configuration/build, DNS record IDs and fields, domains, routes, rules, TLS status and active Worker version IDs privately. Back up the encrypted `thoemmi/thomasfreudenberg-com/prod` stack without `--show-secrets`. Check for pending operations, drift and conflicting hostnames. Run the `github-pages` check below.
2. Use the [stage table](../infra/hosting.ts) below. `websiteHosting` selects one desired state, not an automatic migration. The existing `github-pages` default still previews five DNS imports **plus** the RSS rule and RUM change. Do not apply it for adoption or rollback. The current live baseline has neither redirect nor rate-limit entrypoint; if either now exists, stop and review ownership before using this sequence.
3. With a fresh encrypted backup and separate approvals, preview `adopt`: only the five protected A records. Then `pages` removes the import options and proposes RUM deactivation if still outstanding. Approve this separately and verify a clean `pages` preview before the window. Keep RUM off on recovery.
4. Verify permissions in both directions. The shared credential still needs [DNS Write](https://developers.cloudflare.com/api/dns/records/methods/delete/) for the website zone, [Custom Domain access](https://developers.cloudflare.com/api/workers/domains/methods/update/) for the account and, separately, [Account Settings Write](https://developers.cloudflare.com/api/resources/rum/subresources/site_info/methods/update/) for the RUM change. Verify the production Worker is visible to Pulumi; an empty script list can reflect limited credentials. Do not extend the deployment token.
5. Accept the exact release candidate on the preview address, production privacy settings and release artifact. Separately provision and verify the production Worker with Wrangler, apex Turnstile configuration, GitHub App bindings and intended `main` PR base. Recheck that counter namespace `110232` is free before first deployment and distinct from preview `110231`. The preview-only widget and service are not production targets.
6. For each stage, review `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` against the fresh inventory. Stop on any unrelated diff. Get explicit approval for each destructive step. Never bundle RUM changes or unrelated imports into a DNS operation.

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

Run one command from the repository root in the Dev Container at the corresponding stage. [The probe](../tests/hosting.cjs) issues 13 HTTPS GETs without credentials or redirect following. It does not test DNS ownership, rate-limit enforcement or submission.

| Command | Apex | www article with query | Old RSS with query | GET comments |
| --- | --- | --- | --- | --- |
| `node tests/hosting.cjs github-pages` | Pages | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs redirects` | Pages | 308, query kept | Both 301 directly to apex feed, query dropped | 404 |
| `node tests/hosting.cjs workers` | Worker with comment form and widget | 308, query kept | Both 301 directly to apex feed, query dropped | 405, `Allow: POST` |

The probe also checks the historical ASPX target (Pages: octet-stream; Worker: HTML), CSS, feed, sitemap, robots, direct `/404.html` (200) and a missing URL (404). If the baseline changes, review the difference before relying on these expectations.
