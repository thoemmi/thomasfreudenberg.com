# Analytics output-state repair review

Reviewed on November 22, 2026, after signed commit `c857a1c` recorded the import-marker cleanup, actual-import report, and plan updates. The user authorized investigation only: no further state mutation, deployment, or activation. All operational checks used CLI/API access inside the Dev Container; no browser was queried.

Follow-up: this review was committed as `89f5674`. The user separately approved the [November 28 state correction](analytics-state-correction-2026-11-28.md); it succeeded with a fresh encrypted backup and an accepted ordinary preview. The sections below retain the investigation's earlier, unapplied status.

## Root cause

The protected existing site's saved inputs already contain `enabled: true` and `lite: false`, matching the program. Its outputs omit these values. More importantly, the saved secret `__pulumi_raw_state_delta` contains explicit null replacements for both fields.

The pinned bridge [prioritizes that raw-state delta](https://github.com/pulumi/pulumi-terraform-bridge/blob/v3.143.0/pkg/pf/tfbridge/resource_state.go#L241-L273), whose [replacement entries override projected properties](https://github.com/pulumi/pulumi-terraform-bridge/blob/v3.143.0/pkg/tfbridge/rawstate.go#L84-L100). Adding only two visible output booleans is therefore insufficient. `__meta` is not the cause; it stores schema/private-state metadata.

Cloudflare's pinned model marks enabled/lite [no_refresh](https://github.com/cloudflare/terraform-provider-cloudflare/blob/8e7a366035f75193ac78ef5b0470dac41add9efb/internal/services/web_analytics_site/model.go). A normal [provider Read](https://github.com/pulumi/pulumi-terraform-bridge/blob/v3.143.0/pkg/pf/tfbridge/provider_read.go#L55-L103) reconstructs the old raw state before GET and preserves these fields; old inputs do not repair their raw-state nulls automatically. A refresh alone is not a demonstrated remedy.

## Read-only provider experiment

Used the installed Cloudflare 6.24.0 provider on loopback with its actual RPC protocol, not a mock. Captured the actual stack and Check-validated desired inputs from a normal non-refreshing preview. Decrypted data stayed in process memory; no candidate checkpoint or plaintext secret file was written. Provider logs and secret values were withheld.

Only Configure, Diff, and Read RPCs were invoked. Read used the Cloudflare GET implementation; no Create/Update/Delete or engine apply was called.

| Diagnostic state, in memory only | Provider result |
| --- | --- |
| Actual saved outputs | Changes: enabled/lite and dependent rules/ruleset/siteToken/snippet |
| Add enabled/lite, retain old raw-state delta | Same changes; hypothesis disproved |
| Add enabled/lite, discard stale delta in the copy, then let Read regenerate it | No changes or replacements |
| Read the regenerated result again, retaining its new delta | Identical outputs; still no changes or replacements |

The regenerated result differs from actual saved outputs on exactly three top-level keys: `enabled`, `lite`, and `__pulumi_raw_state_delta`. The resource ID remains the same. The provider's Diff returns `DIFF_NONE` with empty diff/replacement lists, and another Read changes no output keys. Non-policy outputs remain unchanged.

This is a provider-planning and read-stability result, not a successful normal preview against repaired backend state. It does not discover previously unreadable live policy values: the two booleans are deliberately seeded from the reviewed configuration. Discarding stale metadata in the diagnostic copy is manual state preparation, not an automatic provider fix.

## Live policy evidence and limits

Read-only public HTTP checks returned 200 for the homepage and Cloudflare trace. The trace identified the request as EU traffic; the returned homepage contained the Analytics beacon script with the existing site's matching token. No page JavaScript or beacon request was executed. Raw HTML, trace/IP, and site token were not emitted.

The management GET still reports automatic setup, an enabled ruleset, and one rule, but no top-level enabled/lite fields. The observed EU script inclusion supports the reviewed behavior; it does not prove an API `lite: false` value or universal delivery. The live `gh-pages` head matches the cached baseline, which has no manual Cloudflare beacon tag; automatic injection is the supported inference, not a separately verified delivery guarantee.

## Safe route and approval gate

A narrowly scoped, provider-regenerated state repair is a viable candidate. It avoids an Analytics PUT, keeps both explicit policy inputs, and does not suppress future diffs. Do not hand-edit the opaque raw-state delta or apply the current ordinary plan.

Pinned Pulumi 3.277.0 source provides a secret-preserving application path: CLI [stack import reads stdin and deserializes the checkpoint](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/cmd/pulumi/stack/stack_import.go#L73-L129), then [serializes it again before backend upload](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/cmd/pulumi/stack/io.go#L642-L648). Serialization defaults to [secret display disabled](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/resource/stack/deployment.go#L419-L426) and [encrypts secret PropertyValues](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/resource/stack/deployment.go#L877-L914) with the snapshot's secrets manager. Thus a later approved repair could pass the candidate directly from process memory to CLI stdin, with no plaintext candidate file and no direct backend import API. This is source-verified, not an executed import or encryption roundtrip.

The checkpoint [secret envelope parser](https://github.com/pulumi/pulumi/blob/v3.277.0/pkg/resource/stack/deployment.go#L1103-L1135) expects exactly one ciphertext or JSON-serialized plaintext member. Provider RPC secret envelopes are not checkpoint envelopes and must not be copied verbatim. Do not invent a config-ciphertext transplant workflow; use the canonical CLI serialization path and verify the resulting encrypted export.

Before any actual repair, separately review and approve all of these safeguards:

1. Capture a fresh encrypted backup of the current three-resource stack; the earlier empty pre-import backup is not sufficient. Establish an exclusive maintenance window, reject pending operations, and recheck the exact stack/resource/provider identity and checkpoint revision immediately before import. Stop on concurrent changes; do not use force or disable integrity checks.
2. Reproduce the in-memory provider Read/Diff result from fresh state and live GETs. Reject any change beyond the two reviewed booleans and regenerated raw-state delta, any identity/input/protection change, or any remaining diff/replacement.
3. Verify the in-memory RPC-to-checkpoint conversion and retain every secret marker, the same secrets manager, and all unrelated state values/metadata. Never write a decrypted export or plaintext candidate checkpoint. The canonical CLI serializer may change ciphertext bytes without changing secret values; guards must compare semantic values separately from encryption representation.
4. Only after explicit approval, pipe the reviewed candidate to the pinned CLI's state import, with captured/sanitized output and no Cloudflare mutation. Then run the ordinary non-refreshing preview against the actual backend and require Analytics unchanged; the unapproved widget creation may remain proposed.
5. Recheck encryption, state/history identity, widget inventory, and the API-visible Analytics fingerprint. Keep the encrypted backup for separately reviewed recovery; do not restore it automatically over intervening updates.

The source-level encryption path is verified, but candidate conversion and the application procedure have not been executed or accepted. No checkpoint repair, additional import, refresh, provider fork, permission expansion, ignored property, policy removal, or package update was made. An upstream fix remains an alternative to a separately approved state repair.

## Final observed state

The actual stack still contains three resources and one successful history entry: metadata create2 plus the previously approved site import1. Widgets remain zero. The active shared credential remains encrypted, with no environment override; legacy credentials are preserved. The API-visible Analytics fingerprint remains:

`278c5993939b741cdc4d914ec7649f15ea6c273c1f915d95a8c33c46c8187eff`

Actual normal-preview acceptance remains open: widget create1, metadata same2, Analytics update1. Nothing from that preview was applied. No Cloudflare settings write, Worker upload/activation, credential change/revocation, push, or deployment occurred. The new investigation report and plan/guide changes remain uncommitted. No deployment-test script or CI test was added.

Local validation passed in the Dev Container: Markdown lint checked 15 files with zero issues, and infrastructure TypeScript compilation exited 0. `git diff --check` also passed.
