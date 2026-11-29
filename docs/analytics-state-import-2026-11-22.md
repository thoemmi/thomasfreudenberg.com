# Analytics state import and normal preview

Executed on November 22, 2026, after signed commit `3367a62` recorded the reviewed adoption procedure. The user explicitly authorized the existing-site state import and subsequent normal preview, but no deployment or activation.

Follow-up: signed commit `c857a1c` records this report and the import-marker cleanup. A subsequent [read-only repair review](analytics-state-repair-review-2026-11-22.md) identifies the stale raw-state delta and verifies a stable provider-regenerated candidate in memory. Actual state remains unchanged; repair and normal-preview acceptance remain separate approval steps.

Later result: the separately approved [November 28 state correction](analytics-state-correction-2026-11-28.md) resolved the mismatch without changing Cloudflare. Ordinary preview now has Analytics unchanged. The remaining sections describe the November 22 import and its then-open blocker.

## Fresh review and executed scope

Repeated account/zone/site discovery and widget inventory: one intended existing site, zero widgets, zero initial Pulumi resources/history, and unchanged API-visible Analytics configuration. Generated a fresh encrypted-provider manifest and reduced it to the same explicit provider plus the existing protected Analytics identity, with the reviewed policy inputs and no supplied outputs. No Turnstile entry was included.

Private artifacts are under `.pulumi/analytics-adoption-0KdKrQ/`: `generated.json`, `reviewed.json`, and encrypted `before-state.json`. Files are `0600`, the directory is `0700`, and Git ignores them. The backup contains the pre-import empty state, without decrypted secrets. Checked the reviewed file's exact hash and scope immediately before execution.

The repeated import-only preview passed. Then executed the explicitly approved import, without skipping its own preview:

```shell
pulumi import --file ../.pulumi/analytics-adoption-0KdKrQ/reviewed.json \
  --yes --generate-code=false --protect \
  --stack thoemmi/thomasfreudenberg-com/prod --non-interactive \
  --json --diff --suppress-outputs --color never
```

Exit 0; preview and execution both reported two metadata creates (stack/provider) and one existing-site import. No Analytics resource update/create/delete/replace or Turnstile operation occurred. Three debug-level bridge messages concerned missing host/enabled/lite state values; no warning/error was reported. Captured output contained no actual API credential.

## Actual persisted result

The selected Pulumi Cloud stack now contains exactly three entries: stack metadata, provider `cloudflare`, and the protected existing `website-analytics`. The single successful history entry is labelled `kind: update` by the backend, with resource changes `{create: 2, import: 1}`; that label is not an Analytics PUT or deployment.

The state audit verifies the existing account/zone/site identity, exact provider reference, protection, and inputs `autoInstall: true`, `enabled: true`, `lite: false`. Provider credential inputs and outputs are encrypted in the backend export, with no plaintext token. The old per-feature credentials remain untouched. No raw/decrypted state was printed or committed.

## Normal preview: still not acceptable to apply

The first normal preview exposed a remaining one-time import marker in the program. CLI adoption stores the provider's canonical bare site ID and clears `ImportID`; the program still requested `ACCOUNT/SITE`. The [engine comparison](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/resource/deploy/step_generator.go#L1198-L1209) therefore requested another import/replacement. Removed only that one-time option and its unused function argument locally, preserving resource name/provider/protection and all explicit desired inputs. No state ID was edited.

After this cleanup, the normal non-refreshing preview exits 0 and reports **one Turnstile create, two unchanged metadata resources, and one Analytics update**. The replacement/re-import is gone, but Analytics no-change acceptance has **failed**. No proposed operation was applied.

The saved old inputs and desired new inputs are now identical, including enabled/lite; the saved outputs still omit those two fields. The pinned [bridge diff](https://github.com/pulumi/pulumi-terraform-bridge/blob/v3.143.0/pkg/pf/tfbridge/provider_diff.go#L52-L105) builds Terraform prior state from resource output state, then [plans against desired inputs](https://github.com/pulumi/pulumi-terraform-bridge/blob/v3.143.0/pkg/pf/tfbridge/provider_plan.go#L42-L72). Consequently, the missing output booleans still produce changes and dependent computed-output differences. Supplying import inputs alone was insufficient; the successful adoption-only preview never established normal reconciliation acceptance.

The remaining diff lists enabled/lite plus rules/ruleset/siteToken/snippet. It does not prove a live token rotation. Do not apply this plan, remove the desired policy inputs, use ignoreChanges/legacy input-only diff suppression, or grant Analytics write merely to obtain a clean result. No output-state patch, output-supplied/read-bypassing import, provider fork, or additional state mutation was attempted. An upstream fix or a separately reviewed recovery/reconciliation strategy is still needed.

The declaration now assumes prior adoption. A fresh/empty stack must restore/import the existing resource first; cloud discovery alone does not adopt it. Stop on any normal Analytics create/update/delete/replace rather than applying it.

## Live configuration and final boundaries

Post-import and post-preview checks still show zero widgets and the same API-visible configuration fingerprint:

`278c5993939b741cdc4d914ec7649f15ea6c273c1f915d95a8c33c46c8187eff`

No browser access, Cloudflare settings write, `pulumi up`, refresh, destroy, widget creation, Worker upload/activation, credential-policy change, revocation, push, or deployment occurred. The only authorized persistent operation was Pulumi state adoption. The one-time marker cleanup, this report, and accompanying plan/guide updates were subsequently committed as `c857a1c`. Infrastructure typechecking, Markdown lint, and diff validation passed; no deployment tests were added. The normal preview's exit 0 must not be confused with acceptance of its remaining update.
