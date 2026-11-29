# Cloudflare Turnstile readiness

Initially inspected read-only on November 21, 2026, after signed commit `dff07af`. The user subsequently authorized the token provisioning documented below; no widget or deployment was authorized.

## Account and available credentials

Wrangler 4.166.0 is authenticated in the Dev Container as `info@thomasfreudenberg.com` for account `793661c08bd57a91c7774c5dcc423325`. Its authentication diagnostics report the member role `Super Administrator - All Privileges`. This user role does not remove the restrictions on the CLI credential.

The existing OAuth credential has only these scopes:

- `user:read`
- `account:read`
- `workers_scripts:write`
- `offline_access`

The read-only command `wrangler turnstile widget list --json` reached `/accounts/793661c08bd57a91c7774c5dcc423325/challenges/widgets` but failed with Cloudflare authentication error `10000`. It did not return an empty widget list. Wrangler reports that its Turnstile scope, `challenge-widgets.write`, is missing. Its generic recommendation to log in again would also request many unrelated scopes; no broader login was performed.

The [list API](https://developers.cloudflare.com/api/resources/turnstile/subresources/widgets/methods/list/) accepts Turnstile Sites Read/Write or the broader Account Settings Read/Write permissions. The existing OAuth `account:read` is not sufficient for this request, as the live rejection demonstrates. During that initial inspection, no API token was created, enumerated, or copied from another application, and no credential value was printed.

## Widget inventory

The dashboard session initially required login, which the user completed. In the intended account's [Turnstile overview](https://dash.cloudflare.com/793661c08bd57a91c7774c5dcc423325/turnstile), the loaded page displayed no existing widget entries. It showed only the introductory Turnstile Spin panel and the creation buttons. Neither creation path was used.

That initial dashboard observation did not establish an API count or say anything about other accounts. The August baseline also recorded no widgets but was not used as current evidence. The subsequent authenticated API inventory below now confirms zero widgets in the intended account; repeat it before any later creation or import.

## Required access and remaining work

For later Pulumi management, use a separate API token limited to this account and Turnstile editing, without DNS, Workers, general Account Settings Write, or unrelated permissions. Cloudflare's [widget-management guide](https://developers.cloudflare.com/turnstile/get-started/widget-management/api/) calls this `Account:Turnstile:Edit`; the API reference calls the write permission `Turnstile Sites Write`. Read-only Turnstile access is sufficient for inventory alone. Do not reuse Wrangler's OAuth credential as the Pulumi token.

## Token provisioning follow-up

Committed the initial report and plan hints as signed commit `b4cce36`. Prepared a custom user API token with one Account policy. An account-owned service token was not selected because Cloudflare's [compatibility matrix](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/) currently excludes Turnstile.

The user reviewed the summary, created the token, and entered its value through Pulumi's hidden prompt inside the Dev Container. Verified the actual token summary after creation:

- Name: `pulumi-thomasfreudenberg-com-turnstile`.
- Token ID: `61f53cc19a55a6897f75861bc2a4380b` (an identifier, not the secret value).
- One allow policy, solely Turnstile Edit, permission group `755c05aa014b4f9ab263aa80b8167bd8`.
- Account resource: `com.cloudflare.api.account.793661c08bd57a91c7774c5dcc423325`, not all accounts.
- Expiration: February 19, 2027, at 23:59:59 Europe/Berlin (`2027-02-19T22:59:59Z`); no IP restriction.
- No DNS, Worker, general Account Settings, or API-token-management permission was added. Wrangler's OAuth scopes were not changed.

`cloudflareApiToken` is stored as a `secure` ciphertext entry in the ignored `infra/Pulumi.prod.yaml` for `thoemmi/thomasfreudenberg-com/prod`. Tightened that file's initial `0644` permissions to `0600`. Verified that the token does not occur as plaintext in the file and that Pulumi can decrypt it. Decryption and authenticated GET requests ran entirely inside the container, with captured subprocess output and no secret printed or placed in command arguments. The token was never copied into chat or a tracked file.

The user-token verification API returned HTTP 200 and `active`, with the expected ID and expiration. The account's paginated Turnstile API returned HTTP 200 with zero widgets on its first page, completing the inventory. No import candidate exists in this snapshot.

A separate Worker-list GET returned HTTP 200 with an empty array, not the two known Workers; that status alone is not proof of Worker access or denial. A GET of the known preview Worker's settings returned HTTP 403. The actual token policy was rechecked in the dashboard and still contains only the single Turnstile permission. No mutation was used to test permissions.

The ciphertext configuration currently exists locally; this preparation did not upload it as a configuration snapshot in a Pulumi update or create backend resource state. Keep a private backup of the encrypted configuration or a separate token copy in a password manager. A new checkout without that ignored file needs the credential again. The Cloudflare management token bootstraps Pulumi access; it is not the future widget's public sitekey or private Siteverify key. Those widget keys are outputs of the prepared Pulumi resource after a separately approved deployment.

The subsequent account-ID/preview-hostname configuration and authenticated preview are documented in [the preview report](pulumi-preview-2026-11-21.md). Backend-state acceptance, widget provisioning, Worker secret handoff, CI credentials, activation, and end-to-end acceptance remain open. Read-only checks after that preview still show zero Pulumi resources, an empty update history, and zero Cloudflare widgets. No widget, DNS/domain, Worker, or hosting change was made; no update, import, refresh, upload, activation, or push was performed.
