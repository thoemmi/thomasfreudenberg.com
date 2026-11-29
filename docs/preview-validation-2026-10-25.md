# Cloudflare preview validation

Validated on October 25, 2026.

- URL: <https://thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev>
- Worker: `thomasfreudenberg-com-preview`
- Cloudflare version: `0e760741-9a0f-4f6e-8a70-255f05d000c3`, deployed at `2026-10-25T19:36:50.835Z`, serving 100% of preview traffic.
- Source at deployment: commit `26dbdd1` plus the hostname-scoped preview noindex header change recorded alongside this report. Test scripts and documentation are excluded from assets.

## Ownership and authentication

Wrangler manages only the named Worker's code/static-asset deployment and its Cloudflare-owned `workers.dev` address. Its configuration contains no route, custom domain, zone, account override, environment override, or application binding. Production domain and route management remain reserved for Pulumi; no Pulumi project exists yet. No Pulumi operation or production DNS/route mutation was performed.

The user authorized Wrangler through the device flow as the container's `vscode` user. The verified OAuth scopes are account/user read and Worker script write, plus automatic offline token refresh. No DNS/zone/route-write scopes were granted. Credentials remain outside the repository; use the `vscode` user for subsequent Wrangler commands in this container. A predeployment API check confirmed that the preview Worker did not already exist, so no existing Worker was overwritten.

## Results

- The complete local validation passed, including 12 runtime/build tests with no TODOs and a deployment dry-run.
- All 697 served assets matched the local build byte-for-byte over HTTPS, including 286 ASPX redirect documents and all canonical pages. Four requests ran concurrently at most.
- All 283 canonical directory URLs were reachable directly; 565 missing-slash/index aliases returned the expected single-hop 307 to the preview origin.
- All asset responses had the configured security/cache headers and preview-only `X-Robots-Tag: noindex`; HTML/ASPX/CSS/JavaScript MIME types were checked.
- Unknown URLs returned the custom error document with status 404. `/404.html` remained directly reachable with status 200, including query strings and HEAD. Worker source, configuration, `_headers`, and `_redirects` were not exposed.
- CSS, JavaScript, and feed validators produced empty status-304 responses with `Cache-Control: no-cache`.
- The deployed Lunr scripts found representative `async`, `NuGet`, and `Graphviz` results. Browser inspection confirmed the styled home page, immediate `async` search result, and the latest article with its two existing comments. No comment was submitted.

The live edge omits ETag/Last-Modified on HTML responses, including ASPX HTML documents, despite local workerd providing ETags. Both identity and gzip responses were checked. This does not permit stale reuse under `no-cache`, but HTML is downloaded again rather than using conditional 304 responses. No undocumented cause is assumed, and no production setting was changed to work around it.

## Production unchanged

Before and after deployment, the production root returned status 200 with GitHub Pages origin headers and `Last-Modified: Tue, 30 Aug 2022 07:47:04 GMT`. Its HTML SHA-256 was identical: `4707caadbb5b5d2d67c4f595115786b0ce3604c834b52f749ad237cad61158df`.

This completes Phase 6's static-hosting preview acceptance. The comment replacement, privacy updates, analytics decisions, and production cutover remain separate plan phases.
