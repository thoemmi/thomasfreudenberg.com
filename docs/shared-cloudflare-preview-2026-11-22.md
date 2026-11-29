# Shared Cloudflare credential and discovery preview

Inspected on November 22, 2026, after signed commit `7adfba7` recorded the shared-provider and automatic-ID refactor. Only read checks and a preview were authorized; no import, deployment, or activation was authorized or performed.

Follow-up after commit `3c915ce`: a dedicated [CLI adoption preview](analytics-adoption-preview-2026-11-22.md) supplies the missing inputs and avoids the extra Analytics update. No actual import has occurred, so the normal programmatic-import preview described below is still expected against the empty stack.

## Credential scope and storage

The user created `pulumi-thomasfreudenberg-com` and entered it through Pulumi's hidden prompt as encrypted standard configuration `cloudflare:apiToken`. The actual policy summary was checked after creation/rotation:

- Turnstile Edit and Account Settings Read, restricted to the intended account.
- Zone Read, restricted to `thomasfreudenberg.com` in that account.
- Expiration: February 20, 2027, at 23:59:59 Europe/Berlin (`2027-02-20T22:59:59Z`). No IP filter.
- No Analytics write, DNS write, Worker, or token-management permission was added.

The token ID returned by self-verification is `263ae93594d767ab65f8fa01c73348fc`; this is not the secret value. After the user's final rotation, CLI/API-only verification reported active status and the same expected ID/expiration. The shared value is encrypted in the ignored, mode-`0600` stack configuration, is absent as plaintext from that file, and is not overridden by an environment credential. The two former per-feature ciphertext entries and tokens remain unchanged; no cleanup or revocation is authorized implicitly.

The browser still showed the one-time value after creation and again in the different rotation dialog. Both values appeared in browser observation output. The user subsequently confirmed a second rotation and secure storage of the replacement; the follow-up used only CLI/API, with no browser query. The replacement authenticated successfully, and the repeated preview's captured output contained no replacement value. Credential replacement acceptance is now complete; no token value is recorded in this report. This does not undo the historical observations or prove old-value rejection independently: no previous secret was reused for a negative authentication probe. Further checks must continue to avoid the browser's Secret view.

## Read-only identity and inventory checks

Using the encrypted shared credential inside the Dev Container, authenticated GET requests verified:

- Exactly one exact-name zone for `thomasfreudenberg.com`, belonging to the expected account.
- Exactly one existing Analytics site whose `ruleset.zone_tag` matches that zone.
- Zero Turnstile widgets in the paginated account inventory.
- Automatic Analytics setup remains enabled; top-level `enabled` and `lite` fields remain absent from the GET result.

No account, zone, or site ID was manually supplied to the Pulumi program. The code uses the pinned provider's discovery functions and the returned `siteTag` as the existing import identity. An initial direct verification request used the non-list Analytics path and returned 405; switching that verification helper to the documented GET `/rum/site_info/list` succeeded. No application or infrastructure source change was needed for that diagnostic correction.

## Actual discovery-based preview

Executed inside the Dev Container:

```shell
pulumi preview --stack thoemmi/thomasfreudenberg-com/prod \
  --non-interactive --refresh=false --json --suppress-outputs \
  --show-secrets=false --color never
```

The preview was repeated successfully with the final replacement credential. Exit status was 0 with no diagnostics, and the operation set was unchanged:

| Proposed operation | Count | Scope |
| --- | --- | --- |
| Create | 3 | Pulumi stack metadata, one Cloudflare provider, and the reviewed Turnstile widget |
| Import | 1 | The existing protected Analytics site, using discovered IDs |
| Update | 1 | The same Analytics site after import |

Both resources use the same provider. Turnstile still targets only the reviewed preview hostname, Managed mode, `no_clearance`, world region, and deletion protection. No Analytics creation, Zone resource, replacement, deletion, DNS/domain/routing change, Worker code/binding, or WAF rule is proposed.

The Analytics update still lists `enabled`, `lite`, and computed `rules`, `ruleset`, `siteToken`, and `snippet` differences. Imported inputs contain `accountId`, `zoneTag`, and `autoInstall`, but not the two explicit policy inputs. The shared token and automatic IDs do not fix that known provider/import limitation. The plan must not be applied as-is; safe adoption remains a separate unresolved item. See [the earlier import analysis](web-analytics-import-preview-2026-11-22.md).

The preview's provider input was `[secret]`; captured stdout/stderr contained no shared credential value. Only selected metadata was emitted. No raw preview JSON or plaintext credential was written to a report or tracked file. This preview-output check does not negate the browser-observation incident described above.

## Post-preview state

Read checks before and after the preview returned zero Pulumi resources, zero update-history entries, and the same API-visible Analytics configuration fingerprint. The final replacement was also checked before and after its repeated preview; `pulumi stack` independently confirms zero resources:

`278c5993939b741cdc4d914ec7649f15ea6c273c1f915d95a8c33c46c8187eff`

This covers automatic setup, returned enabled/lite fields, rules, and ruleset values, not inaccessible fields or independent proof of beacon delivery. No `pulumi up`, actual import, refresh, destroy, Cloudflare settings write, widget creation, Worker upload/activation, token revocation, commit, push, or deployment was executed during these checks. The evidence and plan follow-up remain uncommitted.
