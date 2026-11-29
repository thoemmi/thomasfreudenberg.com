# Analytics state correction and normal preview

Executed on November 28, 2026, after the user explicitly approved the pure state correction, a fresh encrypted backup, and the subsequent normal preview. Signed commit `89f5674` first recorded the preceding [repair review](analytics-state-repair-review-2026-11-22.md), plan, and guide. No deployment or activation was authorized.

Follow-up: this execution report and its plan/guide updates were committed as `43ac803`. The subsequent [resource inventory](cloudflare-resource-inventory-2026-11-28.md) is read-only and leaves incomplete DNS/route/ruleset access explicitly open.

## Fresh preflight and backup

CLI/API checks inside the Dev Container reconfirmed Pulumi 3.277.0, Cloudflare provider 6.24.0, the exact protected Analytics/provider identities, three state resources, no pending operations, and one successful prior history entry at version 1. The old enabled/lite output values were still missing. The effective credential remained encrypted local configuration, without an environment override; no configuration or legacy credential was changed.

Authenticated GETs verified the intended zone/account/site, automatic setup, enabled ruleset, and zero widgets. The ordinary pre-correction preview still had widget create1, metadata same2, and Analytics update1. An independent source review found no concrete unsafe mutation or serialization gap; it noted that a final export comparison cannot itself provide an atomic lock against competing writers. No other infrastructure operation was started, and snapshot/history comparisons immediately before import passed.

Fresh private artifacts are under `.pulumi/analytics-repair-2026-11-28-w13rQV/`:

- `before-state.json`: encrypted export of the actual three-resource stack before correction.
- `after-state.json`: encrypted export after correction.
- `review.json` and `result.json`: selected hashes and nonsecret verification metadata.

The directory is `0700`, files are `0600`, and Git ignores them. The November 22 empty pre-import snapshot was not reused or overwritten. Neither a decrypted export nor a plaintext candidate checkpoint was written to disk.

## Executed correction

Reproduced the actual provider Read/Diff experiment from fresh state and Check-validated inputs. In memory only, seeded the reviewed enabled/lite values, discarded stale raw-state delta, and let provider Read regenerate it through Cloudflare GET. Exactly these Analytics output keys changed:

- `enabled`: true.
- `lite`: false.
- `__pulumi_raw_state_delta`: provider-regenerated, preserving nested secret markers.

Provider Diff returned NONE with no replacements; a second Read was identical. The RPC-to-checkpoint secret-envelope conversion round-tripped in memory. Exact full-state/path/identity/input/protection, configuration, live-GET, and snapshot/history guards passed against the reviewed candidate and fresh backup.

Applied that candidate once through stdin to:

```shell
pulumi stack import --stack thoemmi/thomasfreudenberg-com/prod \
  --non-interactive --color never
```

The pinned CLI deserialized the candidate and re-encrypted secret values before backend upload. No direct backend API bypass, force, disabled integrity check, resource Update RPC, actual refresh, or Cloudflare mutation was used. Import exited 0. Captured output and decrypted data stayed in memory and were not emitted.

## Persisted state and history

The complete decrypted-state semantic hash matches the reviewed candidate. All resource identities, inputs, protection, unrelated outputs, secrets-manager configuration, and manifest match the reviewed state. Default export secret envelopes contain ciphertext, not plaintext. The local configuration hash is unchanged.

Backend history now has two successful entries. New version 2 is `kind: import`, with checkpoint resource counts `{create: 0, delete: 0, same: 1, update: 2}`. These are state differences, not two Cloudflare updates: the provider's apiToken input/output ciphertexts were re-encrypted without changing their value, and Analytics has the three reviewed output changes. The root stack entry is byte-structure unchanged. The previous version 1 metadata/site-adoption entry is retained.

## Ordinary preview: accepted

The normal non-refreshing preview exited 0 with no diagnostics. Its summary is **create1, same3**, with no update, replacement, deletion, or re-import:

- Stack metadata: unchanged.
- Provider `cloudflare`: unchanged.
- Protected existing `website-analytics`: unchanged.
- Prepared `comment-turnstile`: create proposed only; not provisioned.

The initial detailed completeness guard expected unchanged Analytics in the default step list, but Pulumi omits that entry unless requested. Repeated only the read-only preview with `--show-sames` to verify all four identities explicitly; no second state write or rollback was attempted.

Final GETs confirm the full Analytics response fingerprint is unchanged from the fresh preflight, and widgets remain zero. State still contains three resources with no pending operations. No browser access, Cloudflare setting/permission/credential change, `pulumi up`, actual refresh, destroy, Worker upload/activation, push, or deployment occurred. The normal-preview blocker is resolved; widget provisioning, handoff, and end-to-end comment acceptance still need their own approvals.

Markdown lint, infrastructure TypeScript compilation, and diff validation passed before the review commit and after this execution report: 16 Markdown files, zero lint findings, TypeScript exit 0, and a clean diff check. No automated deployment tests or reusable bootstrap/provisioning script were added. This execution report and its plan/guide follow-up were subsequently committed as `43ac803`; the private operational helper/artifacts remain ignored. Backup restoration was not exercised or authorized as an automatic fallback.
