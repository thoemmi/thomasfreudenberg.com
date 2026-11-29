# Web Analytics preparation

Prepared on November 21, 2026, after commit `cb5dbc2`. The user explicitly chose to include EU visitors (`lite: false`) and authorized configuration preparation only, without deployment or activation.

The subsequent separate read credential and authenticated import-preview result are documented in [the November 22 report](web-analytics-import-preview-2026-11-22.md). That preview reveals an additional update and has not been applied; the remaining text records the earlier staged preparation.

## Existing resource, not a new site

A read-only dashboard inventory found exactly one Web Analytics site, `thomasfreudenberg.com`, marked Automatic setup and created approximately six years ago. Its Manage site page has Enable selected; Enable excluding visitor data in the EU, manual snippet installation, and Disable are not selected. The existing configuration therefore already enables automatic RUM without the EU exclusion. This is configuration evidence, not a new measurement of script delivery or collected visits.

The August baseline had already recorded this site. The current inspection reconfirmed it instead of treating that old snapshot as current evidence. The zone overview verified the intended account/domain and its zone ID. The verified zone ID and existing Analytics site ID are stored only as nonsecret `zoneId` and `webAnalyticsSiteId` values in the ignored stack configuration. The token remains encrypted and the file remains `0600`.

No dashboard setting, existing rule, DNS record, script, or resource was changed. Disabling automatic setup would itself alter existing behavior and was not authorized; creating another site would duplicate the current resource.

## Staged Pulumi declaration

`infra/web-analytics.ts` exports `declareExistingWebAnalytics` with required account, zone, site, and provider inputs. It prepares a managed import with:

- `zoneTag` referencing the existing zone, without declaring or adopting a Zone resource.
- `autoInstall: true` and `enabled: true`, matching the existing automatic setup.
- `lite: false`, matching the user's EU-inclusion decision and current setting.
- An explicit `import: ACCOUNT_ID/SITE_ID` identity and `protect: true`.

The function is included in strict TypeScript checking but is neither imported nor called by `infra/index.ts`. It therefore registers no Analytics resource in the current program. No feature flag, separate stack, new credential, manual beacon, public token output, or creation fallback was added. The current Pulumi entry point remains Turnstile-only.

The exact installed Cloudflare SDK 6.24.0 documents these inputs and the import identity. `enabled` applies only when `autoInstall` is true; it is not a general off switch for manual installation. See the [Cloudflare configuration guide](https://developers.cloudflare.com/web-analytics/get-started/) and [update API](https://developers.cloudflare.com/api/resources/rum/subresources/site_info/methods/update/).

## Import and permission acceptance remain open

The existing credential has only Turnstile rights and was not broadened or used to claim Analytics API acceptance. The SDK/API document Account Settings Read for reading/importing and Account Settings Write for management. Appropriate access and wiring the staged declaration require a separate reviewed step; no token was created or changed here.

Inspected the provider's pinned upstream [resource implementation](https://github.com/cloudflare/terraform-provider-cloudflare/blob/8e7a366035f75193ac78ef5b0470dac41add9efb/internal/services/web_analytics_site/resource.go) and [model](https://github.com/cloudflare/terraform-provider-cloudflare/blob/8e7a366035f75193ac78ef5b0470dac41add9efb/internal/services/web_analytics_site/model.go). Import reads with GET and restores the zone ID from the returned ruleset. Several input fields, including `enabled` and `lite`, are marked `no_refresh`; their desired values are not established as top-level fields by the documented GET response. Consequently, a no-change import has not been proven. Review the first authorized import preview carefully and do not apply an unexpected update, replacement, or creation merely because the displayed settings look equivalent.

## Validation and boundaries

Strict infrastructure typechecking covers both files. The current entry-point preview still exits 0 without diagnostics and proposes exactly the existing three Turnstile-only creates: stack, provider, widget. No Analytics resource appears; this proves the preparation is not wired in, not that an Analytics import has been validated. Token redaction remains intact. Pulumi still reports zero resources and `[]` update history.

Markdown lint and `git diff --check` passed. No automated deployment tests were added. No `pulumi up`, import, refresh, destroy, resource provisioning, script injection, analytics enable/disable action, credential expansion, Worker upload/activation, commit, push, or deployment was performed. Privacy-page work and actual import/management acceptance remain open.
