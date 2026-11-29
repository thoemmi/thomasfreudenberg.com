# Cloudflare rate-limit readiness

Inspected read-only on November 21, 2026, after signed commit `faa4f2f`.

## Scope and authentication

Wrangler 4.120.0 remains authenticated in the Dev Container with account/user read, Worker-script write, and offline refresh scopes. No additional scopes were requested. Only GET requests were used for the remote inventory; no upload, activation, secret change, rule, domain, DNS, or GitHub artifact was created.

The zone query for `thomasfreudenberg.com` returned HTTP 200 with an empty result. The current token has no `zone:read` scope. This does not establish that the zone is absent; its current plan, existing rate-limit rules, and remaining rule quota were not verified. They require an authorized zone-level read before the Pulumi implementation.

## Worker namespace inventory

The classic script/service lists and the current Workers list agreed on two Workers. Both services have only their default `production` environment. Version lists requested page 1 with 100 results per page; reported totals were one version for `redirects` and three for the preview, so no further pages remained.

Each retained version was fetched individually using the [current Worker version API](https://developers.cloudflare.com/api/resources/workers/subresources/beta/subresources/workers/subresources/versions/methods/get/). Its binding metadata is in `result.bindings`; do not infer binding absence from the older Scripts version response. Secret values were not printed or saved.

| Worker | Retained version | Binding metadata | Active traffic |
| --- | --- | --- | --- |
| `redirects` | `0e0b3d50-8161-4e6a-9bc4-6c9adcbba26a` | No bindings | 100% |
| `thomasfreudenberg-com-preview` | `0e760741-9a0f-4f6e-8a70-255f05d000c3` | No bindings; static assets configured | 100% |
| `thomasfreudenberg-com-preview` | `02518594-da55-4d9a-9b9f-5db0b446437b` | No bindings; unsuccessful earlier secret staging | None |
| `thomasfreudenberg-com-preview` | `c2ab102d-a181-41e1-8e66-f1aa30fcd43d` | Assets and six `secret_text` bindings | None |

No rate-limit binding, including namespace `110231`, was found in these settings or retained versions. This is a snapshot of the two accessible regular Workers, not a namespace reservation or proof about deleted versions, inaccessible resources, or Workers for Platforms. Repeat the check before deployment and keep the future production namespace separate if its counters should be independent of preview traffic.

Preview deployment `44a50549-1bf3-41f8-8254-c72a128886f4` still assigns 100% to the old static version. The staged API version remains inactive. Current settings can reflect staged bindings; the deployment response, not those settings alone, establishes which version receives traffic.

## Native binding acceptance still open

The configured five attempts per 60 seconds and namespace syntax match the [runtime documentation](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). Its documented Wrangler minimum is 4.36.0; this project pins 4.120.0. The documentation does not provide an account-specific read-only capability check. Neither the successful local dry-run nor an unused namespace proves hosted entitlement or enforcement.

The binding has not been uploaded or exercised remotely. Hosted rejection behavior and allowance replenishment remain acceptance work. Counters are approximate per Cloudflare location, not a strict global quota. No paid-plan upgrade is assumed or authorized.

## Separate zone rule

The additional ten-requests-per-ten-seconds rule belongs to Pulumi and the zone's [`http_ratelimit` ruleset](https://developers.cloudflare.com/waf/rate-limiting-rules/create-api/). It is separate from the Worker's native binding.

The direct preview address is in Cloudflare's [managed `workers.dev` zone](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Therefore a rule in the user's own zone cannot protect that direct address; this follows from the separate zone ownership. Accepting the zone rule requires a deliberately selected nonproduction hostname in the owned zone, not a claim that the `workers.dev` test covers it. No test hostname was selected or provisioned.

If the zone is on Free, the [published WAF limits](https://developers.cloudflare.com/waf/rate-limiting-rules/) allow one IP-counted rule with ten-second counting and mitigation windows. Free expressions support Path and Verified Bot, but not Host or Method. A path-only `/api/comments` rule would also match that path on other proxied hostnames in the zone. Check current plan/quota and review that scope before applying anything; do not silently broaden the rule or upgrade the plan.

Remaining work: authorized zone inventory, reviewed Pulumi configuration and test-hostname choice, real Turnstile configuration, hosted native-limit checks, and zone-rule acceptance. Preview activation and production cutover remain separate explicit approvals.
