# thomasfreudenberg.com

Source code for my personal website. The migration from GitHub Pages to Cloudflare Workers Static Assets is still in progress; the current status is tracked in the [modernization plan](MODERNIZATION_PLAN.md).

## Source branches

`origin/gh-pages` remains the live Jekyll source. Work continues on `storyless/modernization-plan`. A local-only `main` candidate was prepared at signed `1898fc7`, retaining the complete `gh-pages` ancestry and the tested modernization tree. No checkout, merge, history rewrite or remote publication was performed. Final history/integration, publication and changing the default branch still need explicit approval; this candidate is not the cutover.

`master` remains the unchanged legacy Pretzel/Azure reference, not the website source. Keep it and the existing GitHub Pages configuration until the separately reviewed cutover and rollback period; do not delete or rename either branch as routine cleanup. Generated output, dependency caches and local secret/state files remain ignored, never part of the source branch.

## Local development

All project tooling runs in the Dev Container. The host only needs Git, a container runtime, and a Dev Container-capable editor. Ruby, Jekyll, Node.js, Wrangler, and Pulumi do not need to be installed on the host.

The container uses Microsoft's prebuilt Ruby Dev Container image (image release 4.1.7) on Debian Bookworm, pinned to a multi-platform image digest for ARM64 and AMD64. It contains Ruby 3.4.13; Ruby is no longer compiled during setup. Bundler remains pinned to 4.0.18, Node.js follows LTS major 24, and the Pulumi CLI keeps its existing version/checksums.

When switching an existing checkout, use **Dev Containers: Rebuild Container**. Its automatic dependency installation regenerates native gem extensions for the new Ruby build.

1. Open the repository in the Dev Container. `bundle install` and `npm ci` run automatically when the container is created. Both dependency caches are stored in project-specific Docker volumes.
2. Start the website locally:

   ```shell
   JEKYLL_ENV=production bundle exec jekyll serve \
     --host 0.0.0.0 \
     --port 4000 \
     --force_polling
   ```

3. Open <http://localhost:4000>. Port `4000` is forwarded by the Dev Container.

Production mode is required for complete comparisons because Minimal Mistakes hides configured comments in development mode.

Font Awesome Free **7.3.1** is served locally from `assets/vendor/fontawesome/7.3.1/`: the unmodified `css/all.min.css`, four referenced WOFF2 fonts and upstream `LICENSE.txt`. The `_includes/head.html` override matches Minimal Mistakes 4.28.0's head include except for the two stylesheet URLs (normal preload and no-JavaScript fallback); compare it again when updating the theme. No npm dependency or asset-copy build step is required.

The files come from the official [`@fortawesome/fontawesome-free` 7.3.1 npm archive](https://registry.npmjs.org/@fortawesome/fontawesome-free/-/fontawesome-free-7.3.1.tgz), verified against its registry SHA-512 integrity. Archive SHA-256: `ca4e32843bd81711894385c2466fb19c55cfd32ef3c58830b2d1df7bd42e6571`. For a deliberate update, download the exact release, verify its registry integrity, replace the same CSS/font/license files, and update the versioned paths/tests. Keep the upstream license and CSS attribution intact. `test:assets` checks local font references, used icon classes and removal of the CDN/obsolete Google 404 helper.

## Local Cloudflare Worker

Inside the Dev Container, run:

```shell
npm run dev:worker
```

This builds Jekyll in production mode and starts the pinned Wrangler locally at <http://localhost:8787>. The Dev Container forwards port `8787`; reopen the container after updating its port configuration if needed. After editing site content, run `npm run build` in another terminal to refresh the assets. Stop Wrangler with Ctrl+C.

Locally, `wrangler.jsonc` serves `_site` as [Static Assets with a Worker script](https://developers.cloudflare.com/workers/static-assets/). Matching assets are served first; the Worker runs first for `/api/comments`, `/avatars` and `/avatars/*`, and unmatched paths also reach it before being delegated to the `ASSETS` binding for the custom 404. The comment endpoint runs the GitHub workflow only with explicit Turnstile and GitHub configuration; otherwise it returns 503 without creating a comment. Wrangler is pinned to 4.166.0 and bundles workerd 1.20261119.1. The application compatibility date remains `2026-08-01`; updating the tooling does not opt into newer compatibility flags. The [preview](https://thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev/) serves the Worker and static assets; production remains on GitHub Pages.

Worker sources use TypeScript. `npm run typecheck:worker` regenerates Cloudflare runtime and binding types under the ignored `.wrangler/` directory and runs the strict TypeScript checker; `npm test` includes this check. Wrangler's bundling alone does not perform typechecking.

The local `custom` comment provider uses the theme's extension points in `_includes/comments-providers/` to render historical comments and the article form. Comments are ordered by date, oldest first; position-based `#commentN` anchors can change when order changes. The form sends JSON containing `slug`, `name`, `message`, `email`, `url`, `submissionId`, and a Turnstile token to `/api/comments`. Email and website are optional. The form generates a random submission ID after a token is present and reuses it for retries with the same field values, even with a new Turnstile token. Submitting changed content or a confirmed success starts a new attempt. The ID and previous field values are held only in page memory, so a reload or another tab starts a new attempt; no local or session storage is used. A failed request leaves the form contents in place and shows an accessible error. The Worker validates the method, exact same-origin header, JSON, submission ID, field limits and format, and article slug against the build-generated list of comment-enabled posts. It checks Markdown input with `markdown-it`; this does not replace safe output rendering or guarantee identical interpretation by Jekyll's Kramdown. Only after successful validation, the application rate check, and Turnstile verification does it request a GitHub installation token and run the retry-aware comment workflow. It returns 202 with `{ "submitted": true }` only after a PR is confirmed, including a matching existing PR. Missing configuration or a GitHub failure returns a generic 503, without credentials, GitHub details, or a PR URL. Invalid input keeps its existing 4xx responses. The preview uses a real Turnstile widget; the production site does not use this endpoint yet.

The application rate check uses Cloudflare's native [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), configured for five eligible attempts per 60 seconds per IP. It runs after input and known-article validation but before Siteverify or GitHub; subsequent verification/upstream failures still consume an attempt. Keys use only Cloudflare's `CF-Connecting-IP`, canonicalized for IPv4/IPv6, never `X-Forwarded-For` or `X-Real-IP`. Missing/invalid client identity or an unavailable limiter fails closed with 503. A denied request returns 429 with `Retry-After: 60`; the form retains its contents and retry ID and asks the reader to wait a minute. The application does not log or store IPs in comment records. The native counter is approximate and local to each Cloudflare location, not a strict global quota; readers behind the same public IP share an allowance. No Durable Object, database, or in-memory application counter is added. Wrangler uses separate counter namespaces for preview (`110231`) and production (`110232`). Recheck the account inventory before deployment: reusing an ID would let preview attempts consume the production allowance. The separate ten-requests-per-ten-seconds edge rule remains a Pulumi task. The preview returned 429 during a burst and later accepted another attempt. The sixth request is not guaranteed to be the first blocked one.

After validation and Turnstile verification, the Worker prepares the YAML record using the validated submission ID and a server-generated timestamp. It normalizes the input and includes only an optional SHA-256 Gravatar email hash, never the raw email or Turnstile token. The GitHub workflow saves this public record; retries preserve an already stored timestamp. The custom provider escapes metadata, validates links and avatar hashes, and sanitizes the HTML produced by Jekyll's Kramdown renderer before calling the pinned theme's `comment.html`. The theme processes the message as Markdown again; the security filter checks that second pass against the same policy and falls back to escaped plain text if necessary. It also removes active links beyond five and does not allow comment images. A hash is not a guarantee of email anonymity, since email addresses can be guessed. No comments are rendered if the security plugin or any required filter is unavailable. A preview submission created [test PR #616](https://github.com/thoemmi/thomasfreudenberg.com/pull/616) with a single YAML file. Rendering after a merge and redeployment remains unverified.

Three exact historical messages receive a narrow compatibility repair before Markdown conversion so that an MSBuild XML block, an inline `<exec>` example, and an `<img>` example remain visible as inert text. The repair checks the comment ID, article slug, and a hash of the original message; it does not modify the source YAML or change how other comments are sanitized.

The comment endpoint uses the GitHub modules through pinned Octokit core, REST endpoint methods, and App authentication for typed API calls and RS256 JWT signing. App authentication is used separately, not as an automatic request hook; no retry or throttling plugin is enabled. A shared Worker transport enforces the GitHub origin, manual redirects, a five-second timeout per request, and bounded, valid UTF-8 JSON responses. Installation tokens are requested for one configured repository with `contents` and `pull_requests` write permissions using [GitHub's scoped token exchange](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app). Repository targets come only from Worker configuration, never from submitted fields. The module expects an unencrypted PKCS#8 private key provisioned as a Worker secret, not a committed file or Wrangler variable. Local tests use an ephemeral key and mocked responses, including the complete API path. The active preview Worker authenticated as the GitHub App and created the test PR.

The GitHub integration requires these runtime bindings; none has a default:

| Binding | Purpose |
| --- | --- |
| `GITHUB_APP_CLIENT_ID` | GitHub App client ID used as the JWT issuer |
| `GITHUB_APP_INSTALLATION_ID` | Installation ID for the target repository |
| `GITHUB_APP_PRIVATE_KEY` | Unencrypted PKCS#8 PEM, supplied only as a secret |
| `GITHUB_OWNER` | Repository owner |
| `GITHUB_REPOSITORY` | Repository name, without the owner |
| `GITHUB_BASE_BRANCH` | Explicit target branch; the current adapter accepts a simple branch name without slashes |

For local development, supply bindings through the ignored `.dev.vars`; do not commit it, print its contents, or put credentials in container environment metadata. The PEM private key must contain real line breaks. Only configuring all bindings enables real GitHub requests, so do not use real credentials for the mocked tests. Deployment secret provisioning remains a separate step. Requests obtain an installation token after Turnstile verification; the Worker does not cache or log it.

### Credential provisioning and rotation

Use a dedicated GitHub App installed only on `thoemmi/thomasfreudenberg.com`, with Contents and Pull requests read/write and the required Metadata read access. The Worker needs no webhooks, user authorization flow, client secret, or access to other repositories. Inspect an existing App and its installation before creating another one or changing its permissions.

Generate or locate the App's private key without putting it in chat, logs, command arguments, shell history, or Git. Convert GitHub's downloaded PKCS#1 PEM to the PKCS#8 format expected by the Worker inside the Dev Container. Keep temporary key files in a private directory with mode `0700` and key files with mode `0600`; a local `.dev.vars` containing credentials must also have mode `0600`. An ignored file is still plaintext, not a vault. Do not leave downloaded or temporary copies in a shared location.

For Cloudflare, upload the private key as a Worker secret through Wrangler, not a dashboard change or a plaintext `vars` binding. [Cloudflare's secret commands](https://developers.cloudflare.com/workers/configuration/secrets/#secrets-on-deployed-workers) have different deployment effects: `wrangler secret put` and `wrangler secret bulk` deploy immediately, whereas the versioned commands do not activate traffic. In this repository, `wrangler versions secret bulk` reported success against the old assets-only preview but produced no bindings; do not trust that message alone. The verified setup path was `wrangler versions upload --secrets-file` with the tested Worker code, explicit preview name, and a private temporary JSON file. Check that the resulting version has all intended `secret_text` bindings and that the active deployment ID and traffic percentages are unchanged. A stored secret on an undeployed version is not yet active; deployment and an authenticated check remain separate acceptance steps. Confirm that the later deployed version actually contains the intended secret bindings rather than assuming they carry over from another undeployed version.

The November 21, 2026 setup reused App `JekyllBlogComments` (App ID `110231`, installation `16206892`) on the single blog repository. Its Issues permission was removed; Contents/Pull requests write and Metadata read remain. The old key was retained. The December 13 preview inherited all six GitHub secrets from staged version `c2ab102d-a181-41e1-8e66-f1aa30fcd43d` without exposing their values. The target base is currently `gh-pages`; update it deliberately to `main` during the planned cutover. The original installation test token was revoked. The temporary plaintext key/payload files were removed; Cloudflare does not offer secret-value download, so any later local reprovisioning needs a separately supplied key or a newly generated key. Provisioning scripts remain explicitly deferred at the user's request.

For rotation, add a new GitHub key while the old key still works, verify its public-key fingerprint, and test a narrowly scoped installation token without printing it. Provision the replacement Worker secret, deliberately activate the intended version when deployment is authorized, then verify authentication through that active version. Keep the old key until the new version is accepted and rollback no longer needs it. Revoking the old key is a separate irreversible operation requiring approval; [GitHub App private keys do not expire automatically](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps). A fingerprint match alone does not prove that the stored Worker secret works.

### GitHub comment workflow

The branch-creation module reads the current commit of the configured base branch and creates a `comments/<UUID>` branch at that commit. The API workflow supplies the stable submission ID. It does not automatically retry a failed request: a timeout after GitHub accepted branch creation may leave a branch behind.

The file-creation module prepares the YAML with the existing serializer and sends a create request for `_data/comments/<slug>/comment-<UUID>.yml` to that branch. It does not send an update SHA or retry an uncertain write. A lost response can leave the actual write outcome unknown; a later user retry reads the existing artifacts instead of overwriting them.

The pull-request module requests a PR using only the article slug in fixed title and body templates; it checks the returned repository, refs, URL, and head commit against the commit returned by file creation. This is a post-creation check, not an atomic precondition: a changed branch or lost response can leave a PR whose outcome needs reconciliation. The module does not retry or delete anything.

`worker/github-submission.ts` combines these adapters with simple retry detection, tested locally both in isolation and through `/api/comments` with mocked external responses. The same submission ID determines both the branch and file names. Before writing, it looks for an existing PR, including closed or merged PRs, and verifies the saved public comment fields at that PR's immutable head commit. A matching result is reused, never reopened; the original stored date is preserved. A branch/file left by a previous attempt can be resumed. A branch without the expected file is resumed only if GitHub confirms it has no changes relative to the base; conflicting or ambiguous results fail without overwriting or deleting anything. Only a confirmed GET 404 means absence. Writes are never automatically retried, but a later user-initiated retry can read and reuse their results after a lost response. Every API retry still requires a valid Turnstile token. No Durable Object, database, or Worker-local lock is used. This is best-effort protection against accidental repeats, not global exactly-once processing or protection across reloads and tabs. The local endpoint also recognized the existing preview comment in PR #616 using live GitHub reads without writes. This check simulated authentication; it did not resubmit the hosted form.

Turnstile has no site key in the default configuration, so no widget is rendered and the form cannot submit. With an explicitly configured public `turnstile.site_key`, the form loads Cloudflare's script and explicitly renders a Managed widget only on a valid submission attempt, not on article load, scrolling, focus or draft editing. Submission waits for the success callback, then rechecks the current field validity. Script loading has a 15-second deadline and the challenge a two-minute deadline; failure preserves the draft and releases the submit button. Each attempt gets a fresh widget/token. Cleanup removes the widget rather than resetting it and starting another background check; automatic challenge retries/refreshes are disabled. No consent banner or assertion of legal approval is introduced by delaying the request.

The Worker additionally requires the secret binding `TURNSTILE_SECRET_KEY` and an exact `TURNSTILE_HOSTNAME`; a missing binding leaves the endpoint unavailable. The hostname in Cloudflare's Siteverify response must match both that binding and the request hostname. Server-side token validation and single-use enforcement remain mandatory. Test builds use the public dummy key in `tests/turnstile-config.yml` only through an explicit configuration override; never use Cloudflare's dummy site or secret keys in a deployed environment. The preview build uses its own public site key, with the corresponding secret and hostname bound to the preview Worker. The production hostname, approval and rollout remain separate. Delayed loading reduces passive requests but does not settle the separate necessity/legal-basis review of Turnstile, including Cloudflare's detector-improvement role.

The root `_headers` file is explicitly included in the Jekyll build. Its `/blog/*.aspx` rule gives legacy redirect documents `Content-Type: text/html; charset=utf-8` through [Cloudflare's static header configuration](https://developers.cloudflare.com/workers/static-assets/headers/). The wildcard matches nested paths, while the `.aspx` suffix keeps the rule scoped to the old documents. Their status 200 and HTML/JavaScript/meta-refresh behavior are preserved. Worker code does not need to run for these files.

The global `/*` rule applies these policies to static pages, assets, and custom 404 responses:

- `X-Content-Type-Options: nosniff` enforces the declared MIME type. CSS and JavaScript retain their own types; ASPX documents use the explicit HTML rule above.
- `X-Frame-Options: SAMEORIGIN` and CSP `frame-ancestors 'self'` prevent other origins from framing the site. CSP also restricts base URLs to the same origin and disables object/plugin content. This is a limited CSP: it deliberately has no `default-src` or `script-src` restriction, preserving existing inline scripts, Gists, reCAPTCHA, remote styles, and historical resources. It is not a complete script-injection defense.
- `Referrer-Policy: strict-origin-when-cross-origin` limits cross-origin referrer detail. `Permissions-Policy` disables camera, microphone, and geolocation, which the site does not use.
- `Strict-Transport-Security: max-age=86400` starts with a one-day, host-only [HSTS policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security). It neither includes subdomains nor requests preload; unrelated subdomain services remain outside its scope. A cached policy persists until expiry unless reset over HTTPS with `max-age=0`. HTTPS enforcement must be checked at the later test deployment; local HTTP tests only verify header delivery.
- `Cache-Control: no-cache` permits storage but requires [revalidation before reuse](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control#no-cache). ETags allow unchanged content to return an empty 304 response. This conservative policy covers HTML, feeds, and assets because filenames are not fingerprinted; long `immutable` caching is deferred until versioned asset URLs exist. Cloudflare's internal asset caching remains platform-managed.

Worker-generated API responses set their own `no-store`, `nosniff`, and JSON Content-Type headers on both success and failure; static `_headers` rules do not apply to them.

Comment avatars use `/avatars/<hash>` or `/avatars/default` on the same origin. The existing Worker fetches only fixed 80px Gravatar images with `d=mm`, supports historical MD5 and new SHA-256 hashes, masks IP-forwarding headers and never copies browser cookies, referrers or other request headers. It returns only PNG/JPEG/GIF/WebP responses of at most 256 KiB, with a five-second upstream deadline and no redirects. Response headers are rebuilt without upstream cookies. Successful images are cached for one day in browsers and the data-center-local Worker cache; failures are not cached and never redirect the reader to Gravatar. The theme's comment include is retained, with a narrowly validated avatar-URL rewrite after rendering. The preview serves these images from its own origin and cache hits have been observed. This does not verify every browser request or the headers Gravatar receives. No new resource, binding or secret is needed.

HTMLProofer excludes only the exact dynamic avatar URL shape from filesystem checks; rendered-comment checks validate those references and `test:worker` exercises their routing, privacy boundary and caching in local workerd with mocked upstream images.

After building, validate the Worker deployment configuration without uploading it:

```shell
npm run check:worker
```

The Worker `thomasfreudenberg-com-preview` is deployed at <https://thomasfreudenberg-com-preview.thomasfreudenberg-redirects.workers.dev> for preproduction validation. The October 25, 2026 deployment and remote checks are recorded in [the preview validation report](docs/preview-validation-2026-10-25.md). Wrangler declares no production domains or routes. Pulumi manages the planned Custom Domains and only reads the legacy routes.

Preview static asset responses on `thomasfreudenberg-com-preview.<account>.workers.dev` receive `X-Robots-Tag: noindex`. The hostname-scoped rule does not apply to the production domain, which is covered by a separate local regression check.

After an explicitly authorized preview deployment, test the returned HTTPS address against the exact local build that was uploaded:

```shell
npm run test:preview -- https://thomasfreudenberg-com-preview.ACCOUNT.workers.dev
```

Append `--avatars-only` to recheck avatar delivery without the exact uploaded build. This mode compares just the avatar paths in preview HTML with a local build of the same comments. Both modes fetch each distinct avatar and use a fresh synthetic hash to check repeat GET and HEAD responses for a cache hit. If requests move between Cloudflare data centers, a cache hit may not be observable in one run.

Replace `ACCOUNT` with the account subdomain returned by Wrangler. This manual network check only accepts the named preview Worker on `workers.dev`, limits concurrency to four requests, compares every deployed asset with the local build, checks canonical aliases/custom 404s/HEAD/ETag behavior, and executes the deployed Lunr index with representative search terms. Do not rebuild between deployment and this check, because generated feed timestamps would change. The test is separate from the offline `npm test` workflow and requires neither deployment credentials nor access to production. The live edge currently omits ETags on HTML but returns them for CSS, JavaScript, and the feed: the remote check reports this difference and requires successful 304 validation for those assets. `no-cache` still requires an HTML network response before reuse; local HTML 304 behavior alone is not a remote guarantee.

The local routing audit covers all 283 canonical directory URLs, 565 missing-slash/index aliases, and the 286 legacy ASPX documents. Cloudflare's default [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/) currently produces:

| Request | Result |
| --- | --- |
| `/about/` | 200, generated page |
| `/about`, `/about/index.html`, `/about.html` | 307 directly to `/about/` |
| `/index.html` | 307 directly to `/` |
| Existing legacy `.aspx` path | 200, preserved HTML/JavaScript/meta-refresh redirect |
| Unknown directory or HTML file | 404, custom error page |
| `/404.html` | 200 directly, existing canonical URL preserved |

Query strings survive normalization, and HEAD requests preserve redirect status/Location without a response body. The source `_redirects` file is explicitly included in the build and uses Cloudflare's [internal proxying](https://developers.cloudflare.com/workers/static-assets/redirects/#proxying) rule `/404.html /404 200` to serve the error document without changing the browser URL. This preserves direct status-200 access to `/404.html` and its generated canonical URL; unknown URLs still return the custom document with status 404. The proxy runs as part of static asset handling without changing other HTML normalization rules.

The complete build is also checked against the conservative [Workers Free asset limits](https://developers.cloudflare.com/workers/platform/limits/#static-assets): at most 20,000 files and 25 MiB per file. The check counts all regular output files, including `_headers` and `_redirects`, and reports the total bytes and largest file. The October 25, 2026 build with preview noindex configuration contains 699 files (23,856,988 bytes in total); excluding the two control files, that is 697 assets. The largest is an existing PowerPoint download at 2,914,489 bytes. These results fit the free-tier envelope without assuming the account's actual plan or changing any assets.

## Validation

The complete local validation covers Markdown, the production build, internal links, search, metadata, and legacy redirects:

```shell
npm test
```

The individual steps are:

```shell
npm run lint:markdown
npm run test:tooling
npm run test:workflows
npm run build
npm run typecheck:worker
npm run typecheck:infra
npm run test:links
npm run test:assets
npm run test:search
npm run test:comments
npm run test:metadata
npm run test:redirects
npm run test:worker
```

The site-facing `test:*` commands require a previously generated `_site` build; `test:tooling` and `test:workflows` run independently. Generated `_site` files are not committed.

`test:workflows` checks that only the final protected publish step references a GitHub secret and that the artifact includes only the checked website and bundled Worker/map. It runs the actual publish shell with a dummy token, synthetic account and an isolated `npx` stub: the token must reach the environment, never arguments or output, and missing/invalid configuration must stop before publishing. No real credential, Wrangler upload or network request is involved. These checks do not test GitHub's runner masking or real Wrangler error logs.

`test:metadata` checks canonical URLs and Open Graph fields on every page in the baseline inventory, sitemap coverage, and feed identity and entry metadata against the preserved baseline. Feed generation timestamps and rendered article HTML are deliberately not compared byte-for-byte. The approved canonical apex `thomasfreudenberg.com` is preserved; deferred description/image follow-ups remain in the modernization plan.

`test:redirects` checks all legacy paths from the baseline for matching canonical, JavaScript, meta-refresh, and fallback-link targets, plus `noindex` and an existing canonical destination without a redirect chain. This validates generated files only; HTTP behavior on Cloudflare remains a hosting acceptance step.

`test:comments` validates the generated form and permitted slug list on all article pages, checks chronological order, existing comment counts and Gravatar image URLs, and verifies existing comments and tie ordering on representative pages. It round-trips prepared YAML through Ruby and renders synthetic comments in isolated Jekyll builds to check output safety, double Markdown conversion and missing filters; it also checks the Markdown round-trip for all historical comments. It builds a temporary site with Cloudflare's public dummy site key, tests the generated form script against the local Worker, and exercises request and Turnstile verification in workerd with mocked Siteverify responses. It does not create a comment or a GitHub pull request.

`test:worker` starts an isolated local workerd runtime using Wrangler's test harness and the actual `wrangler.jsonc`, then shuts it down automatically. It verifies all 286 baseline redirects' HTML Content-Type and unchanged response bodies, HEAD/query handling, unaffected asset types, and custom 404 responses for unknown ASPX paths. It also checks security/cache headers across representative pages, assets, feeds, redirects, and 404s, including ETag revalidation with empty 304 responses, plus build file-count/size limits. No separate dev server or Cloudflare login is required.

`test:tooling` checks the Markdown linter's inline/display-math parsing, its transitive math renderer, and rejection of inherited KaTeX trust settings. Wrangler 4.166.0 and markdownlint-cli2 0.24.2 are exact stable pins. The latter still depends on `micromark-extension-math@3.1.0`, whose `katex: ^0.16.0` range cannot receive the [KaTeX security fix](https://github.com/KaTeX/KaTeX/security/advisories/GHSA-238p-pmpm-9mq7). A parent/version-scoped npm override selects current stable KaTeX 0.19.1 only for that dependency. This deliberately crosses the upstream range; the extra tests verify this project's used API paths. Reassess/remove the override when the upstream math dependency accepts a patched version. It affects development tooling, not Jekyll's article/comment rendering or the Worker Markdown parser.

## Pull request validation

The workflow in [`.github/workflows/validate.yml`](.github/workflows/validate.yml) runs PR checks on Ubuntu 24.04 using the existing Dev Container, Dockerfile and dependency-install lifecycle. Actions are pinned to reviewed commit SHAs, and Dev Container CLI 0.91.0 is installed explicitly before the action. Project Ruby/Bundler/Node versions and locked dependencies therefore use the same configuration as local development.

The workflow checks for lockfile drift, runs `npm test` and performs the non-uploading `npm run check:worker`. It has read-only repository permissions, does not persist checkout credentials or inherit runner environment variables, publishes no container image, and receives no Cloudflare/Pulumi/GitHub-App secrets. It does not execute Pulumi or deploy the website. Hosted validation passes on draft PR [#615](https://github.com/thoemmi/thomasfreudenberg.com/pull/615); the additional live fork-PR test was explicitly waived, not performed.

## Website deployment (prepared, disabled)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) prepares publication after a push to the future `main` branch of this repository. Both jobs require the repository variable `WEBSITE_DEPLOYMENT_ENABLED` to equal `true`; it is currently absent. There is no PR or manual deployment trigger. Do not enable it before separate cutover approval.

Before enabling deployment, set the GitHub Actions **repository variable** `TURNSTILE_SITE_KEY` to the [public site key](https://developers.cloudflare.com/turnstile/get-started/) of the widget approved for the production hostname. The current widget is preview-only. Do not use its key for production. The build runs before the protected `production` job, so an Environment variable there would arrive too late. Keep `TURNSTILE_SECRET_KEY` exclusively in the Worker.

The Dev Container receives the public key by name. Jekyll uses it as `turnstile.site_key` for this build only. A missing or empty deployment variable stops the build. The site accepts its current public key format (`0x` followed by 22 letters, digits, underscores or hyphens); this check cannot establish which hostname the key belongs to. Validation checks the exact key on every generated article form before packaging. The PR workflow and ordinary local builds do not require a key.

The build job runs full validation in the same Dev Container without deployment credentials, builds `_site` once, and bundles the production Worker in a Wrangler dry-run. It packages only `_site` and the bundled Worker/map into a one-day artifact. The deployment job downloads that exact artifact by ID from the same run, fails on a digest mismatch, and uses locked Wrangler with `--no-bundle`; neither Jekyll nor Worker compilation runs again. Node/npm run only on the GitHub runner for this publishing step, not on the development host. If the artifact expires before approval, rerun the complete workflow rather than rebuilding inside the deployment job.

The separate [`wrangler.production.jsonc`](wrangler.production.jsonc) targets `thomasfreudenberg-com`, disables `workers.dev` and preview URLs, and preserves the tested asset/API/runtime configuration. The preview configuration is unchanged. Neither configuration manages domains or routes. Pulumi owns the planned Custom Domains, but only reads the legacy `/blog/*` routes. The workflow never executes Pulumi or provisions application secrets. Previously provisioned Worker secrets are retained by Wrangler; the production Worker still requires its own approved provisioning and comment-configuration acceptance.

The two additional full-SHA artifact Actions (`upload-artifact` 7.0.2 and `download-artifact` 8.0.2) were separately approved and verified in the repository policy on November 29: exactly five exceptions, with broad GitHub/verified-creator allowances still disabled. The `production` Environment is now configured for the exact `main` branch, without tag rules, with required reviewer `thoemmi` and administrator bypass disabled. Self-review remains allowed so the sole maintainer can manually approve his own changes. Its nonsecret `CLOUDFLARE_ACCOUNT_ID` is set to the verified existing account; its secret store is empty. Concurrency serializes production workflows without cancelling an in-progress deployment.

The deployment token must be an account-owned token with `Editor` access only to the existing production Worker, not an account-wide Workers token or the Pulumi credential. [Cloudflare requires the Worker to exist before granting per-Worker access](https://developers.cloudflare.com/workers/authorization/workers/). Fresh November 29 API checks confirm that `thomasfreudenberg-com` does not yet exist, so no token was created. The user explicitly deferred it until initial Worker creation, which still requires separate deployment approval; it is not a reason to grant broader CI rights. After that approved bootstrap, provision the token privately as the Environment secret `CLOUDFLARE_API_TOKEN`. Do not put it in command arguments, chat, repository variables or files. Do not copy GitHub-App/Turnstile secrets into this workflow. Installation/build steps receive no deployment credential; only the final publish step receives it through the runtime environment, never outputs or logs.

Hosted approval/secret behavior, effective token scope, artifact transfer and actual deployment remain unverified. Only the approved Action exceptions, protected Environment and nonsecret account variable have been configured; no deployment credential or Cloudflare resource was created. Finish the planned branch integration, Turnstile/public-sitekey setup, GitHub-base update, native rate-limit inventory/acceptance, live preview acceptance and cutover review before enabling it; preparing a workflow is not rollout approval.

The updated [`/privacy/` page source](_pages/privacy.md) is an explicit migration draft, not approved for publication. Its technical data flows have been reviewed; applicable legal bases, provider retention and international-transfer arrangements still need confirmation. Finalize that statement and recheck the active hosting/comment features before any publication or cutover; do not remove the visible draft notice merely because the build passes.

The publish step explicitly keeps `WRANGLER_LOG_SANITIZE=true`, including for debug logging. The pinned CLI omits sensitive request/response diagnostics and redacts Authorization headers. Keep the deployment token as a single Environment secret; this workflow generates no additional credentials needing their own mask registration. Follow [GitHub's secret-handling guidance](https://docs.github.com/en/actions/reference/security/secure-use#use-secrets-for-sensitive-information) and inspect the first separately approved hosted run's logs without intentionally printing a real token. Local stub tests are not proof of hosted redaction.

## Infrastructure

The Pulumi TypeScript project under [`infra/`](infra/README.md) describes protected Turnstile, the already adopted Analytics site, the five website A records and the future Worker Custom Domains/rules. It uses the root npm workspace/lockfile and discovers account, zone and Analytics IDs from the reviewed domain. The infrastructure guide records the existing stack, reviewed previews and remaining import/provisioning/secret-handoff gates; the old Turnstile-only scaffold description no longer applies. `npm run typecheck:infra` validates the source without cloud credentials. Normal website/comment workflows include that static check but never execute Pulumi or apply infrastructure.

## Credentials

Authenticate Pulumi and Wrangler interactively in the Dev Container when needed:

```shell
pulumi login
npx wrangler login --device --scopes account:read user:read workers_scripts:write
```

Tokens are not passed through the Dev Container configuration. Local Worker secrets will be stored in `.dev.vars`; this file and `.env*` are excluded from Git. Production deployments and infrastructure changes are not yet part of the local development workflow.

The device flow lets the user authorize Wrangler in a browser without forwarding a callback port into the container. The selected scopes cover account/user inspection and Worker script deployment; DNS, zone, and route-write scopes are not requested. Later infrastructure authentication is a separate Pulumi step. Never copy OAuth tokens, device codes, or credential files into this repository.
