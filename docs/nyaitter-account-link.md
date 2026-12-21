# Nyaitter account linking

The Account screen (`web/account-stage.mjs`) is drawn entirely on the Canvas stage with the game's pixel glyphs and palette (`#aaccff` header/idle rows, `#6666ff` active rows and headings, white panel, `#aaaaaa`/`#25324d` secondary text). Invisible native buttons preserve keyboard/touch/assistive access and a `.sr-only` live status carries the state text; there is no generic HTML panel. It reads the same-origin `/api/account/nyaitter` endpoints and shows:

- **NOT CONFIGURED** — when the host has no verified account-link configuration (or the session endpoint is absent, e.g. static hosting). Local play is unchanged and no account can be linked.
- **NOT LINKED** — `LINK NYAITTER` posts `/start` and navigates only to the validated HTTPS authorization URL.
- **LINKED** — the verified display profile (identifier, display name, optional handle) and `UNLINK` (`POST /unlink`).
- A checking state while `GET /session` is in flight and an error state when it fails; neither invents a linked state.

Entry points are drawn in the existing scenes and reuse the same layout coordinates:

- **Title**: the `ACCOUNT` capsule at the lower right of the title stage (`web/title-stage.mjs`).
- **Picker**: the `ACCOUNT` capsule directly below the Settings gear in the left gutter (`web/picker-stage.mjs`).
- **Settings**: the fifth `アカウント` tab next to 画面/タッチ/表示/音源 (`web/settings-stage.mjs`, `web/index.html`). It opens the Account stage and returns to the same settings tab.

Returning from the provider lands on `/?nyaitter-link=linked|denied|failed`. That value is only a navigation hint: `consumeNyaitterLinkOutcome` strips it from the URL and opens the Account screen, whose state always comes from `GET /session`. If the hint says `linked` while the session is unlinked, the screen shows the unlinked state with "連携状態を確認できませんでした". Browser storage is not used for account state; only the Worker's host-bound store keeps the linked profile.

## Server setup

- Register a dedicated Nyaitter app and the exact HTTPS callback: `https://<game-host>/api/account/nyaitter/callback`. The issuer API and approval page are separate validated server settings (`nyaitterApiBase` ends in `/api` or `/server`; `nyaitterAuthorizePage` is an HTTPS page ending in `/`). Only pass the app credential from the host's secret store at deploy/runtime. Never put it into the canvas, packaged JavaScript, the repository or browser storage. The packaged build calls `createNyaitterAccountLink()` with no configuration, so every host stays genuinely unavailable until wired.
- Pass the verified host actor resolver (for example, Sites' trusted, site-scoped authenticated user ID on its own boundary) and a private, atomic store to `createNyaitterAccountLink`. It is not a replacement for the host sign-in service. Never trust an identity asserted by a browser or only a public display ID.

### Host adapter contract

`createNyaitterAccountLink({config, resolveActor, store, fetchImpl, now})` requires all of the following; if any is missing or `config` fails validation, `/session` returns `{available:false,linked:false}` and every other route returns 503.

- `config`: `{gameOrigin, nyaitterApiBase, nyaitterAuthorizePage, appId, appName, apiToken, callback}`. `callback` must equal `gameOrigin + '/api/account/nyaitter/callback'`; the game origin must differ from both provider origins.
- `resolveActor(request): Promise<string|null>` — the host's own authenticated identity for this request. It must verify the host session/credential on the server boundary and return `null` for anonymous requests; never read an actor, viewer, email, or display ID from query parameters, bodies, browser storage, or the Nyaitter display ID. The result is also re-resolved on the attacker-reachable top-level `/callback` redirect, so the callback only completes for the same host actor that began the link.
- `store` — one pending five-minute attempt per actor, atomic across concurrent requests and durable where the host keeps profiles:
  - `getProfile(actor)` returns the saved `{id, name, handle}` or null.
  - `begin(actor, {state, verifier, expiresAt})` replaces only that actor's pending attempt.
  - `claim(actor, state, now)` atomically verifies owner, exact state, unused status and expiry; marks it used and removes the persisted verifier in the same operation; returns `{verifier}` only on success.
  - `finish(actor, state, profile, now)` atomically commits only when the attempt is still the current, claimed, unexpired one for that actor, and stores only the sanitized `{id, name, handle}` (never a token or raw provider response).
  - `clear(actor, state)` removes only a matching attempt (state-conditional).
  - `unlink(actor)` atomically removes the saved profile and invalidates the actor's outstanding attempt; it does not revoke the authorization record in Nyaitter Settings (the user can do that there).
  - Retire expired attempts and profile data on account deletion. The synthetic in-memory store used by `tools/nyaitter-account-link.test.mjs` is a test fixture, not a production adapter.
- `fetchImpl` defaults to global `fetch`; `now` defaults to `Date.now`.

All provider calls are POST, `redirect:'error'`, `credentials:'omit'`, JSON, 8-second timeout, same-origin-validated provider API base. Server responses are read with a 16 KiB limit, strict `application/json` content type and fatal UTF-8 decoding.

- Keep raw callback query values out of logs and metrics. Never give the browser the app secret or store. The only saved data after success are the verified identifier, display name, and handle for the host actor. Do not use the Nyaitter numeric display ID as the authoritative host account identity or as permission to access any other user data.

Server contract: `/nyaitter-auth/initiate` receives the existing S256 fields and `/nyaitter-auth/token` receives the matching verifier, both with app ID and app credential. The only requested scope is `profile:read`. Current Server provides the profile on exchange and issues no access token without `continuous_access`, so the link does not call `userinfo`, request continuous access, or store a token; a token exchange response containing `access_token` is rejected. State and PKCE verifier are 32 random bytes (base64url, 43 characters); the challenge is SHA-256 base64url (`S256`); the authorization URL must be exactly the configured approval page plus `#nyaitter-auth?request_id=req_<48 hex>`. Callback requires a single valid `state`, a single `code` matching `authcode_<64 hex>` (a `token` alias is accepted only when equal to `code`), `error=access_denied` without a code/token becomes `denied`, and every failure returns `303 /?nyaitter-link=failed` with `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`. An unlink or a newer `/start` that happens while a callback exchange is in flight makes `store.finish` fail, so the late exchange cannot recreate a link.

This implementation still needs a real registration, callback allowlist, credentials, host actor/atomic storage wiring, and HTTPS deployment to be enabled. The packaged test build does not enable any of them, and no deployment or real user linkage was attempted.

## Verification

- `node --test tools/nyaitter-account-link.test.mjs` — 6 contract tests: genuine unavailability/isolation, host actor & same-origin POST requirements (no request-supplied viewer or return URL), tight wire + S256 + one-use state + profile-only persistence + replay/cross-actor rejection, invalid/expired/redirected/out-of-scope/token-bearing responses, unlink/newer-start invalidating an in-flight callback, and the browser client parsing/URL-hint handling.
- `node --test tools/nyaitter-account-browser.test.mjs` (Chromium, packaged build) — packaged Worker stays unavailable with no source served; Canvas Title/Picker/Settings entries and the unavailable Account screen; local play flows remain intact; mocked same-origin API drives unlinked/linked/error/hint states; hover/keyboard/touch, PKCE link POST, URL cleanup, unlink POST, storage cleanliness, unsafe authorization URL rejection, and a 412x915 native viewport with 44 px touch targets.
- Screenshots: `/workspace/work/nlaser_screenshots/nyaitter-account-*.png`.
