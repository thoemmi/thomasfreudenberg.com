# Analytics adoption without a Cloudflare update

Prepared on November 22, 2026, after signed commit `3c915ce` recorded the shared-token verification. Only investigation and previews were authorized; actual state adoption remains a separate approval gate.

Follow-up: after commit `3367a62`, the user explicitly approved state adoption. The [actual-import report](analytics-state-import-2026-11-22.md) records successful adoption but a remaining output-state-based Analytics update in the normal preview. This adoption-only preview was not sufficient evidence of normal reconciliation.

## Cause and supported path

The pinned Cloudflare [model](https://github.com/cloudflare/terraform-provider-cloudflare/blob/8e7a366035f75193ac78ef5b0470dac41add9efb/internal/services/web_analytics_site/model.go) marks `enabled` and `lite` as `no_refresh`. Its [importer](https://github.com/cloudflare/terraform-provider-cloudflare/blob/8e7a366035f75193ac78ef5b0470dac41add9efb/internal/services/web_analytics_site/resource.go) reads the existing site, but the API omits those top-level fields. Programmatic import therefore reads incomplete inputs and then plans reconciliation with the declared values. Computed-output differences follow that planned update; they do not prove actual configuration changes or token rotation.

Pulumi 3.277.0 supports supplied `inputs` in CLI import files. Its [merge implementation](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/resource/deploy/step.go#L2071-L2089) fills only missing/null provider-read inputs; returned values stay authoritative. Supplying `enabled: true` and `lite: false` preserves the reviewed policy without a Cloudflare update. These are assertions based on earlier live evidence and the user's decision, not newly returned API fields. Do not supply `outputs`: that would bypass the provider read.

No `ignoreChanges`, omitted EU policy, broader permission, custom provider, or tool upgrade is needed.

## Private, identity-preserving manifest

Ran the normal non-refreshing program preview with `--import-file`. The CLI [serializes full explicit-provider inputs with the stack encrypter](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/cmd/pulumi/operations/preview.go#L240-L270). This preserves provider name `cloudflare`, version `6.24.0`, user-agent settings, and encrypted API credential; an empty explicit provider would not inherit ambient stack configuration.

Mechanically reduced that generated data to:

- The generated explicit provider, with encrypted inputs and no import ID.
- Existing `website-analytics`, referencing that provider, version `6.24.0`, the real `ACCOUNT_ID/SITE_ID`, and inputs `accountId`, `zoneTag`, `autoInstall: true`, `enabled: true`, `lite: false`.

IDs came from fresh exact-name zone discovery and a unique Analytics zone match, not manual stack parameters. Removed the Turnstile placeholder. Neither entry supplies `outputs`.

Private artifacts: `.pulumi/analytics-adoption-Kc79Mf/generated.json` and `reviewed.json`. The directory is `0700`, files are `0600`, and Git ignores both. The credential is an encrypted Pulumi secret object, not plaintext or a `[secret]` placeholder. Checked actual token absence without printing it. No raw secret, decrypted export, or new bootstrap script was added to tracked files. Recreate/review these artifacts from fresh inventory and preview before later adoption, especially after credential or configuration changes.

## Verified preview only

Executed from `infra/` inside the Dev Container:

```shell
pulumi import --file ../.pulumi/analytics-adoption-Kc79Mf/reviewed.json \
  --preview-only --generate-code=false --protect \
  --stack thoemmi/thomasfreudenberg-com/prod --non-interactive \
  --json --diff --suppress-outputs --color never
```

Do not remove `--preview-only` in this phase. The [backend branch](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/backend/httpstate/backend.go#L1687-L1697) selects dry-run and its [snapshot manager](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/backend/httpstate/backend.go#L2284-L2294) discards resource checkpoints. Pulumi Cloud may still record preview metadata.

Exit 0, no diagnostics: two metadata creates (stack/provider) and one protected existing-site import. **No Analytics update, creation, replacement, deletion, or Turnstile operation.** The resulting import inputs retain both policy values; provider/resource URNs match the TypeScript program. Provider display is `[secret]`, captured stdout/stderr contain no actual credential, and only selected metadata was emitted.

This verifies CLI adoption, not ordinary program reconciliation against today's empty state. No actual import occurred. Until separately approved adoption, the normal programmatic-import preview still proposes the update. After adoption, repeat the normal preview to verify Analytics is unchanged; Turnstile creation may still be planned and remains independently unapproved.

## Postchecks and remaining gate

Before/after read checks confirm zero Pulumi resources, zero update-history entries, zero widgets, and unchanged API-visible Analytics configuration fingerprint:

`278c5993939b741cdc4d914ec7649f15ea6c273c1f915d95a8c33c46c8187eff`

The shared credential remains active/encrypted/ignored/0600; both legacy ciphertext entries remain. No browser query, Cloudflare settings write, actual import, `up`, refresh, destroy, widget creation, Worker upload/activation, token-policy change, revocation, push, or deployment occurred. Declarations and pinned versions are unchanged. Independent method review found no concrete unsafe gap. Markdown lint and diff validation passed; no deployment tests were added. New evidence and plan/guide follow-up remain uncommitted.

Next gate: explicitly approve the existing-site state import, repeat inventory/manifest review, adopt only that protected scope with the same provider, then verify ordinary Analytics reconciliation. Approval of this report or its commit is not import/deployment approval.
