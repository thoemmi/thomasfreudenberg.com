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

Keep `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*` on `redirects`. [Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) can run before the Custom Domain, so the preview alone cannot prove production ASPX behavior. Confirm exclusive ownership before adopting either route.

## Go or no-go

1. Freeze concurrent releases. Save the current Pages configuration/build, DNS record IDs and fields, domains, routes, rules, TLS status and active Worker version IDs privately. Back up the encrypted `thoemmi/thomasfreudenberg-com/prod` stack without `--show-secrets`. Check for pending operations, drift and conflicting hostnames. Run the `github-pages` check below.
2. **Do not just flip `websiteHosting`.** The five records and two routes are not in state. `workers` omits unmanaged A records, declares both domains together and also proposes route imports, redirects, rate limiting and a RUM change. [The Pages path](../infra/website-dns.ts) requires all five existing records; it cannot recreate missing records.
3. Proposed Pulumi path: separately approve and isolate adoption of the exact five records, and the two routes only after ownership confirmation. Require an import-only preview; remove one-time import options after adoption and verify unchanged identities. Before deleting anything, implement and rehearse **per-host** detach, attach and recovery stages, including creation of missing A records without import. The current two-mode program does not implement these stages.
4. Verify scoped DNS and [Custom Domain access](https://developers.cloudflare.com/api/workers/domains/methods/update/) for both directions. The shared credential currently lacks provisioning rights. Do not extend the deployment token. Accept the final preview, production privacy settings and release artifact. Separately provision and verify the production Worker with Wrangler, apex Turnstile configuration, GitHub App bindings and intended `main` PR base. The current preview-only widget and service are not production targets.
5. For each stage, review `pulumi preview --stack thoemmi/thomasfreudenberg-com/prod --non-interactive --refresh=false --show-sames --diff --suppress-outputs` from `infra/` against the fresh inventory. Stop on any unrelated diff. Get explicit approval for each destructive step. Never bundle RUM changes or unrelated imports into a DNS operation.

## Proposed sequence

1. While Pages still serves both hosts, activate only the reviewed redirects after approval: legacy RSS 301 first, then `www` 308. Run `redirects`. An unexpected redirect chain, dropped query on ordinary URLs or change to the apex stops the switch.
2. **www first.** In an isolated step, release [Pulumi protection](https://www.pulumi.com/docs/iac/concepts/resources/options/protect/) only on `website-www`. Verify the next deletion concerns just that A record. Remove it, then bind `website-www-domain` in order, never as parallel independent operations. [Custom Domains manage DNS and certificates](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/); do not add a competing A or CNAME. Do not assume [atomic DNS propagation](https://developers.cloudflare.com/dns/manage-dns-records/how-to/batch-record-changes/).
3. Verify the exact hostname, service, enabled binding, managed DNS and valid TLS. Run `redirects` again. A 308 by itself cannot prove the binding: the edge rule also works over Pages. If this fails, recover only www and the changed rules; leave the apex untouched.
4. **Apex last.** Confirm the separately approved zone-wide [comment edge rule](../infra/README.md#comment-edge-rule-acceptance) is ready before exposing submissions. Repeat the ordered transition for `website-apex-108` through `website-apex-111` and `website-apex-domain`. Verify service/version, DNS and TLS again, then run `workers`. Stop on any failed gate.
5. Check the full URL matrix, both legacy routes, search, avatars and headers. Verify rate-limit recovery and an approved comment through PR creation separately. Record UTC times, versions and results. Keep Pages and its branch available throughout the agreed fallback period; disabling it is a separate decision.

## Stop and recover

For wrong service, TLS failure, redirect loop, persistent 5xx or failed acceptance, freeze further changes and re-read actual state. Do not blindly retry a partially completed update. For a later code-only regression with healthy routing, prefer a known-good [Worker version](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) after checking binding compatibility. This does not undo DNS or rules. The first release has no earlier production version.

1. Reconfirm Pages is built and still claims the apex. If disabled, restore and verify the [Pages target](baseline-2026-08-08.md#github-pages-target) before pointing DNS at it. If unavailable, stop and escalate.
2. For each changed host, **apex first**, use the reviewed Pulumi recovery stage. If attached, remove protection in a separate step, then detach only that Custom Domain. Verify its managed DNS is gone. If attachment failed, check for residual records before creating anything. Stop on unknown ownership or unexpected records.
3. Recreate only missing A records from the table, protected, proxied and TTL `1`. Preserve unchanged records. Verify the origin set, HTTPS and the Pages response before continuing to `www`. Return to steady Pages declarations only once all five records exist and state identities match. Restoring a Pulumi state file does not restore DNS.
4. Restore the pre-window redirect and rate-limit configuration, keeping any previously independent rules. Do not re-enable the browser beacon, undo comment PRs or touch the legacy Worker. Recheck both routes and run `github-pages` from a fresh client. Record any deviation from the snapshot; cached permanent redirects can outlive a rollback.

## Read-only checks

Run one command from the repository root in the Dev Container at the corresponding stage. [The probe](../tests/hosting.cjs) issues 13 HTTPS GETs without credentials or redirect following. It does not test DNS ownership, rate-limit enforcement or submission.

| Command | Apex | www article with query | Old RSS with query | GET comments |
| --- | --- | --- | --- | --- |
| `node tests/hosting.cjs github-pages` | Pages | 301, query kept | Apex 404; www 301 to apex path | 404 |
| `node tests/hosting.cjs redirects` | Pages | 308, query kept | Both 301 directly to apex feed, query dropped | 404 |
| `node tests/hosting.cjs workers` | Worker with comment form and widget | 308, query kept | Both 301 directly to apex feed, query dropped | 405, `Allow: POST` |

The probe also checks the historical ASPX target (Pages: octet-stream; Worker: HTML), CSS, feed, sitemap, robots, direct `/404.html` (200) and a missing URL (404). If the baseline changes, review the difference before relying on these expectations.
