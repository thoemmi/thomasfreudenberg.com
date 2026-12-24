# Cloudflare resource inventory and import assessment

Read-only follow-up on November 28, 2026, after signed commit `43ac803` recorded the completed Analytics state correction and accepted normal preview. The user authorized continuing preparation, with no deployment or activation. This inventory is partial: missing zone read permissions prevent complete DNS, route, and ruleset acceptance.

Follow-up: this initial inventory and its plan/guide updates were committed as `bf34993`. The separately confirmed [zone-read extension](cloudflare-token-read-extension-2026-11-28.md) is now saved and API-verified: website DNS, routes and rulesets return 200; rate-limit/Single Redirect entrypoints return missing-entrypoint 404/code10003. The original denied-access observations below are historical, not the current access state. Exact import/declaration assessment remains separate; nothing was adopted or deployed by these verification reads.

## Access and observed resources

Used CLI/API access inside the Dev Container, without browser access. Wrangler 4.166.0 still has the intentionally limited user/account-read, Worker-script-write, and offline-refresh OAuth scopes. No broader login was requested. The shared Pulumi credential supplies the already reviewed zone/account/Analytics/Turnstile access; no token policy or permission was changed. All resource API calls were GETs, with only selected nonsecret metadata emitted.

| Area | Current result | Meaning |
| --- | --- | --- |
| Exact website zone | HTTP 200, active, Free Website plan | Zone identity and base plan verified; remaining WAF quota is not established |
| Worker list | HTTP 200, exactly `redirects` and `thomasfreudenberg-com-preview` | Same two known Workers; not imported into Pulumi |
| Worker custom domains | HTTP 200, zero results, total_count 0 | No custom-domain import candidate in the accessible account |
| Turnstile widgets | HTTP 200, zero results, total_count 0 | Still no existing widget to adopt; creation remains separately gated |
| Legacy Page Rules | HTTP 200, empty list | No legacy Page Rule import candidate; this does not cover Rulesets API redirects |
| Apex and www A-record queries | HTTP 403 with the shared credential | Current origin records/IDs cannot be verified or prepared for import |
| Website-zone Worker routes | HTTP 403 with shared and Wrangler credentials | August's two documented routes are historical evidence, not a freshly verified inventory |
| Zone rulesets and rate-limit/redirect entrypoints | HTTP 403 with the shared credential | Existing rulesets/rules and available quota remain unknown, not empty |

The DNS requests were restricted to the website's exact Apex/www names and record type. Unrelated mail, tunnel, verification, and subdomain records were not emitted or placed in an adoption plan. Public proxy addresses cannot recover the hidden origin record IDs/values.

## Worker versions and active traffic

Deployments and retained-version lists returned HTTP 200. Each version list fits in its first 100-item page, with total_count matching the returned count:

- `redirects`: one retained version, `0e0b3d50-8161-4e6a-9bc4-6c9adcbba26a`, at 100%; deployment `f30df9d0-6c97-40dd-8b09-1756a0848c12`.
- Preview: three retained versions; deployment `44a50549-1bf3-41f8-8254-c72a128886f4` still serves `0e760741-9a0f-4f6e-8a70-255f05d000c3` at 100%.
- Preview versions `02518594-da55-4d9a-9b9f-5db0b446437b` and `c2ab102d-a181-41e1-8e66-f1aa30fcd43d` receive no active traffic. The latter still reports assets plus the six expected GitHub secret-text binding names/types; values were neither requested through a secret-reading mechanism nor emitted.

Fetched all four retained versions through the current version API, with HTTP 200. The staged version exposes its binding array, without a rate-limit binding. The three older versions omit that array, so this follow-up does not claim a fresh complete binding/namespace audit from those omitted fields. Latest settings also do not by themselves prove which version receives traffic. Hosted rate-limit and real-comment acceptance remain open.

## Ownership and import decisions

- Existing Analytics is already adopted and reconciles unchanged; do not repeat adoption. Current Pulumi state still contains only stack/provider/Analytics, with the two successful history entries from adoption and correction.
- Worker code, assets, versions, and runtime bindings remain Wrangler-owned. Do not import either Worker into Pulumi merely to complete the infrastructure list or activate the staged comment version.
- No custom domain or Turnstile import is currently available. Any later creation requires explicit approval; the workers.dev test address is not a custom domain in the user's zone.
- Website DNS and legacy routes require a successful fresh zone read and exact resource IDs before an import proposal. Preserve the legacy production `redirects` Worker and its routing until a separately approved cutover. Never adopt the zone or unrelated DNS records.
- Existing phase rulesets must be inspected before declaring redirect/rate-limit resources. Assess ownership of the complete existing phase and retain unrelated rules rather than assuming a new empty ruleset.

The verified Free plan makes the documented [Free rate-limit restrictions](https://developers.cloudflare.com/waf/rate-limiting-rules/) relevant: one rule, ten-second counting/mitigation windows, and Path/Verified Bot rather than Host/Method expression fields. Existing usage is inaccessible, so a spare rule slot is not proven. A path-only comment rule would affect that path across proxied hostnames in the zone. Canonical-hostname, owned test-hostname, and exact rule-scope decisions remain open; nothing was configured to settle them implicitly.

## Required next authority

Complete the missing inventory only after approval of narrowly scoped read access. The relevant product-specific permission groups are DNS Read, Workers Routes Read, Zone WAF Read, and Dynamic URL Redirects Read, restricted to `thomasfreudenberg.com`. Review the exact effective policy and retest each endpoint after any approved change; do not add write, account-wide, or token-management permissions for this inventory. Keep the shared-token approach instead of introducing another per-feature credential.

Sources: Cloudflare's [zone/account permission catalog](https://developers.cloudflare.com/fundamentals/api/reference/permissions/), [DNS list permissions](https://developers.cloudflare.com/api/resources/dns/subresources/records/methods/list/), [Worker-route list permissions](https://developers.cloudflare.com/api/resources/workers/subresources/routes/methods/list/), and [Page Rule list permissions](https://developers.cloudflare.com/api/resources/page_rules/methods/list/). Zone Read already allowed the Page Rule query; no separate Page Rules grant is requested.

The resource-inventory checkbox remains open. No credential cleanup, import, state correction, actual refresh, Pulumi apply, Worker upload/activation, DNS/rule/domain change, push, or deployment was performed during this follow-up. The shared local configuration remains unchanged and protected; resource state/history remains at three resources/two successful entries, with no pending operations. No reusable provisioning script or deployment test was added. This inventory report and its plan/guide updates were subsequently committed as `bf34993`.

Validation: Markdown lint passes for 17 files with zero findings; infrastructure TypeScript compilation passed before the result-report commit, and only documentation changed afterward. `git diff --check` passes. No automated cloud deployment tests were added.
