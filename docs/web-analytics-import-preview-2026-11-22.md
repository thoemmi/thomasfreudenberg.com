# Web Analytics read access and import preview

Inspected on November 22, 2026, after signed commit `0ae714f` recorded the staged declaration. The user authorized suitable API access and an import preview, not an applied import, deployment, or activation.

Later the same day, the user requested one shared credential and automatic ID discovery. The program/configuration described below is the historical two-provider preview, not the current entry point. The [infrastructure guide](../infra/README.md) documents the new single-provider setup, pending credential consolidation, and required fresh preview. The import/update mismatch below remains unresolved.

## Separate read-only credential

Prepared a custom user token named `pulumi-thomasfreudenberg-com-analytics-preview`. The user reviewed the summary, created it, and entered the value through Pulumi's hidden prompt inside the Dev Container. The actual created policy was then checked in the dashboard:

- Exactly Account Settings Read, permission group `c1fde68c7bcc44588cbb6ddbc16d6480`, for the intended account only.
- No write, token-management, DNS, or Worker permission was added. The existing Turnstile token was not changed.
- Expires February 20, 2027, at 23:59:59 Europe/Berlin (`2027-02-20T22:59:59Z`), with no IP filter.
- Token ID `37fa2c520ba0b47778e8701c57038fd8` identifies the credential; it is not the secret value.

Account Settings Read can read other account settings too; Cloudflare does not document a narrower permission for this [Analytics GET](https://developers.cloudflare.com/api/resources/rum/subresources/site_info/methods/get/). This scope limitation was explained before creation. No additional user/token-read scope was required by the provider.

The new `webAnalyticsApiToken` and existing `cloudflareApiToken` are separate encrypted configuration entries. The ignored `infra/Pulumi.prod.yaml` remains `0600`. New credential plaintext is absent from the file; decryption and API calls ran inside the container with captured subprocess output and no secret in arguments, chat, or tracked files. Verification returned HTTP 200, active status, and the expected expiration. The real Analytics GET returned HTTP 200 and matched the configured existing site and zone.

## Preview integration and result

Wired `declareExistingWebAnalytics` into `index.ts` with a separate `analytics` provider using only the new read credential. Zone/site IDs are required, syntax-checked nonsecret configuration; the declaration keeps the explicit existing-site import identity, deletion protection, and `autoInstall: true`, `enabled: true`, `lite: false`. No site token or snippet output was added.

Executed only:

```shell
pulumi preview --stack thoemmi/thomasfreudenberg-com/prod \
  --non-interactive --refresh=false --json --suppress-outputs \
  --show-secrets=false --color never
```

It exited 0 without diagnostics, but **this is not a no-change import and must not be applied**:

| Proposed operation | Count | Scope |
| --- | --- | --- |
| Create | 4 | Pulumi stack metadata, two provider configurations, and the previously reviewed Turnstile widget |
| Import | 1 | Existing Web Analytics site, protected and using the separate read provider |
| Update | 1 | The same Analytics site after import |

No replacement, deletion, Analytics creation, Zone resource, DNS/domain change, Worker code, binding, or rule is proposed.

The import read establishes `accountId`, `zoneTag`, and `autoInstall: true`, but does not return top-level `enabled` or `lite`. The desired declaration supplies `enabled: true` and `lite: false`, matching the previously observed dashboard. The update's diff reasons are `enabled`, `lite`, and the dependent computed `rules`, `ruleset`, `siteToken`, and `snippet`. These are proposed differences, not observed changes or proof that a token would rotate.

This matches the pinned provider's import/refresh limitation described in [the preparation report](web-analytics-preparation-2026-11-21.md). Pulumi's [programmatic import behavior](https://www.pulumi.com/docs/iac/guides/migration/import/#mismatched-state) permits an import followed by an update when imported inputs and desired inputs differ. An exit-0 preview therefore does not establish an acceptable no-op adoption.

Both provider credentials were redacted as `[secret]`, and the captured preview output was checked for absence of either actual token. Only selected metadata was printed; no raw preview JSON or plaintext secret was saved.

## No changes applied; next-step restriction

Post-preview read-only checks confirmed zero resources in Pulumi state and `[]` update history. The hash of the API-visible Analytics configuration (automatic setup, ruleset and rule values, and any returned enabled/lite fields) is identical before and after. The credential file remains encrypted, ignored, and `0600`. Existing automatic RUM and EU inclusion were not activated, disabled, or changed by this work.

Do not run `pulumi up` against this combined program: it would plan an Analytics update as well as the still-unapproved Turnstile creation. Do not grant write access, omit the desired EU setting, or add `ignoreChanges` merely to obtain a clean-looking import. A no-op adoption strategy or provider fix must be reviewed before a separately approved actual import. Supplying missing imported inputs in a future import procedure is a candidate, not an executed or approved operation here.

Infrastructure typechecking, Markdown lint, and `git diff --check` passed; no automated deployment tests were added. No `pulumi import`, `up`, refresh, destroy, Cloudflare settings write, widget creation, script injection, Worker upload/activation, commit of these new changes, push, or deployment was performed. The new wiring and evidence remain uncommitted.
