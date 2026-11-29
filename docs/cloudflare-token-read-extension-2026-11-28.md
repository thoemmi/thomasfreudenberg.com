# Shared Cloudflare token: verified zone-read extension

Originally prepared on November 28, 2026, after signed commit `bf34993` recorded the [partial resource inventory](cloudflare-resource-inventory-2026-11-28.md). Preparation was committed as `e2c286a`. The user subsequently authorized the Dashboard edit and confirmed the exact final access expansion at action time. The policy is now saved and CLI/API-verified; no deployment or activation was authorized or performed.

## Applied result and CLI/API acceptance

Clicked Update token once after the user's final confirmation. Cloudflare returned **Token has been updated**; the persisted token-list row shows the seven expected capabilities. No Roll/Create/Delete or Secret display was used. The only persistent Cloudflare change was this explicitly approved token-policy extension.

All verification used the existing encrypted Pulumi credential, not Wrangler's different token. Self-verification returns the same active token ID and unchanged expiry `2027-02-20T22:59:59Z`. Formerly denied reads now work:

| Read check | Result |
| --- | --- |
| Exact zone discovery | HTTP 200, one exact intended zone/account |
| Apex A records | HTTP 200, four proxied GitHub Pages origins; one complete page |
| www A records | HTTP 200, one proxied GitHub Pages origin; one complete page |
| Worker routes | HTTP 200, exactly the two known `/blog/*` routes to `redirects` |
| Ruleset list | HTTP 200, four managed rulesets; not adoption targets |
| Rate-limit entrypoint | HTTP 404/code 10003, explicitly missing entrypoint, not denied access |
| Single Redirect entrypoint | HTTP 404/code 10003, explicitly missing entrypoint, not denied access |
| Analytics discovery/details | HTTP 200, one intended match and unchanged configuration fingerprint |
| Widget inventory | HTTP 200, zero widgets with complete pagination |
| Token metadata control | HTTP 403/code 9109, as expected without token-management rights |

The routes are `thomasfreudenberg.com/blog/*` and `*.thomasfreudenberg.com/blog/*`; neither was changed. DNS retention was restricted to the exact website names/type; unrelated zone records were not emitted. Missing phase entrypoints do not authorize creating rules or establish hosted enforcement. Exact import proposals and hostname/rule-scope decisions remain separate work.

Ordinary non-refreshing preview exits 0 without diagnostics: **create1/same3**, with stack/provider/Analytics unchanged and only the still-unapproved Turnstile widget proposed. Default stack export and update history are identical before/after these read checks and preview: three resources, no pending operations, two successful history entries, latest version 2. Local configuration retains its exact earlier hash and mode 0600; there is no environment credential override or secret-value replacement. No decrypted file was written.

The policy-extension/access acceptance item is complete. No Pulumi import/up/refresh, infrastructure setting change, Worker upload, deployment, activation, credential rotation, old-token cleanup or push occurred. This execution evidence and plan/guide follow-up remain uncommitted. Earlier preparation and pre-save observations follow for audit context.

## Pre-save Dashboard comparison

Opened the existing named token's summary and edit form, without visiting a Secret display, Roll, Create, or Delete. The original summary matches the reviewed baseline: Zone Read only on the website zone, Turnstile Edit plus Account Settings Read only on the intended account, expiry `2027-02-20T22:59:59Z`, and empty IP conditions (all IPs allowed).

Added exactly four Read checkboxes inside that existing specific-zone policy. The live final summary and its JSON payload confirm these additional permission-group IDs:

| Addition | Permission-group ID observed in the draft |
| --- | --- |
| DNS Read | `82e64a83756745bbbb1c9c2701bf816b` |
| Workers Routes Read | `2072033d694d415a936eaeb94e6405b8` |
| Zone WAF Read | `dbc512b354774852af2b5a5f4ba3d470` |
| Single Redirect Read | `d8e12db741544d1586ec1d6f5d3c7786` |

Original Zone Read (`c8fed203ed3043cba015a93ad1616f1f`) and the two account permission IDs remain unchanged. The zone resource is still exactly `com.cloudflare.api.account.zone.0c652fb7cc4094f9bfee97c5508fa14f`; the account resource is still exactly `com.cloudflare.api.account.793661c08bd57a91c7774c5dcc423325`. Both effects remain allow, with no wildcard-zone selector or added account permission. Token name, expiry and empty condition object are unchanged; the draft serializes absent not-before as null, with no start restriction added.

At this pre-save stage, the inspection resolved the earlier lack of fresh policy visibility, but the draft was not yet persisted. No Secret value or clipboard copy was requested. The final summary was retained for action-time confirmation; saving and successful GET verification are recorded above.

## Initial CLI/API preparation and limitation

CLI/API-only self-verification returned HTTP 200 for the stored shared token, ID `263ae93594d767ab65f8fa01c73348fc`, with active status and expiry `2027-02-20T22:59:59Z` (February 20, 2027, 23:59:59 CET). The expected existing name is `pulumi-thomasfreudenberg-com`; policy/name/resource restrictions were last reviewed before rotation, not freshly read through this API.

GET of that token's metadata and GET of the permission-group catalog both returned HTTP 403/code 9109, using either the shared credential or the existing Wrangler OAuth credential. Cloudflare documents [API Tokens Read or Write for those reads](https://developers.cloudflare.com/api/resources/user/subresources/tokens/methods/get/), and [API Tokens Write for policy updates](https://developers.cloudflare.com/api/resources/user/subresources/tokens/methods/update/). Neither token-management access nor a broader OAuth login was requested. No token-update, creation, or roll request was sent; no browser was queried.

Without a fresh full policy and permission-group IDs, generating a complete PUT body could drop existing policies or conditions. No guessed IDs, partial replacement payload, or automatic token-management script was created. Existing policy inspection remains a user/admin step; this limitation does not justify granting token-management rights to the infrastructure token.

## Reviewed addition

Add only these zone-category read permissions to the existing token:

| Permission | Inventory purpose |
| --- | --- |
| DNS Read | Read exact website origin records and their IDs before an import proposal |
| Workers Routes Read | Read the legacy website routes and their resource IDs |
| Zone WAF Read | Inspect the rate-limit entrypoint and existing rule usage |
| Dynamic URL Redirects Read | Inspect the Single Redirect phase before declaring canonical redirects |

The [current Cloudflare permission catalog](https://developers.cloudflare.com/fundamentals/api/reference/permissions/) also labels the last capability **Single Redirect Read** in its dashboard-name table. Treat it as the same product permission, not a fifth grant. Verify the selected capability in the actual permission summary instead of choosing an account-wide similarly named permission.

Resource restriction for all four additions: **Include → Specific zone → thomasfreudenberg.com**, zone ID `0c652fb7cc4094f9bfee97c5508fa14f`. No All zones, account-wide resource selector, or wildcard zone scope. DNS Read necessarily permits reading DNS throughout this one zone, including unrelated mail/tunnel records; it is not an Apex/www-only token restriction. The inventory process must continue to select and retain only website-related data.

Keep the reviewed existing grants unchanged: account Turnstile Edit and Account Settings Read only in account `793661c08bd57a91c7774c5dcc423325`, plus Zone Read only in the website zone. Those are the expected baseline, not a freshly retrieved complete policy. Preserve every existing allow/deny policy, resource restriction, token name/status, expiry, not-before value, and IP condition. Stop if the current policy differs from the reviewed baseline; review that difference before saving.

Do not add DNS/route/WAF/redirect writes, account-level WAF, Worker-script rights, API Tokens Read/Write, another per-feature token, or a new expiry. Page Rules were already readable with Zone Read and need no additional grant.

## Original review-before-save procedure

1. Open the [Cloudflare API-token list](https://dash.cloudflare.com/profile/api-tokens) yourself and choose **Edit** for the existing shared token. Do not open a Secret display, create a replacement, or select Roll.
2. Review its current permissions, resource selectors, expiry and conditions against the baseline above. Preserve existing settings; add only the four zone-read capabilities to the specific website zone.
3. Stop before saving and review the complete resulting summary. Actual saving requires separate confirmation; preparation does not authorize a policy mutation.
4. After approval and the edit, report completion without sending any token value. This preparation does not change the value stored in Pulumi. If the UI instead requires rotation/new-secret handling, stop and agree on that separately; never paste a value into chat or command arguments.

This is a credentials-bootstrap handoff, not manual configuration of Pulumi-owned infrastructure. No DNS, rule, route, domain, or widget is edited in this process.

## Read-only acceptance procedure

Use only CLI/API with the existing encrypted credential: repeat self-verification and exact zone discovery, then the previously denied website DNS/route/ruleset/phase GETs. Confirm successful reads, or a documented absence response after authorization, rather than interpreting 403 as empty. Check pagination, record identities, quota and existing rules before any import/declaration. Repeat Analytics and widget discovery to ensure the retained access still works, without attempting any writes.

Compare the effective policy summary to the approved scope, using user/admin review while token metadata remains inaccessible to this token. No write probes are needed. Verify unchanged encrypted local configuration and Pulumi resource/history state. A later ordinary non-refreshing preview must still keep Analytics/provider/stack unchanged and propose only the unapproved widget; nothing from that preview may be applied.

This procedure was initially documented without applying a policy. The actual approved edit and access acceptance are now complete as recorded above; the broader resource/import assessment remains separate. No reusable token-administration script or additional credential was introduced.

Final read-only checks confirm unchanged encrypted local configuration (same hash as before the state correction, mode 0600), no runtime token override, three Pulumi resources, no pending operations, and the same two successful history entries (latest version 2). Current local validation passes: 18 Markdown files with zero lint findings, infrastructure TypeScript compilation exit 0, and `git diff --check`. No deployment tests were added.
