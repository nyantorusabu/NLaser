# Nyaitter account linking

The Account panel uses the same-origin `/api/account/nyaitter` endpoints. With no verified host configuration, `GET /session` returns unavailable and no account can be linked. The finish URL is a navigation hint; the panel reads `GET /session` to show an actual link.

## Server setup

- Register a dedicated Nyaitter app and the exact HTTPS callback: `https://<game-host>/api/account/nyaitter/callback`. The issuer API and approval page are separate validated server settings. Only pass the app credential from the host's secret store. Never put it into the canvas or JavaScript sent to browsers.
- Pass the verified host actor resolver (for example, Sites' trusted, site-scoped authenticated user ID on its own boundary) and a private, atomic store to `createNyaitterAccountLink`. It is not a replacement for the host sign-in service. Never trust an identity asserted by a browser or only a public display ID.
- Store one five-minute attempt per actor. `begin(actor,{state,verifier,expiresAt})` replaces it; `claim(actor,state,now)` must atomically verify owner and expiry, mark used, and remove the persisted verifier; `finish(actor,state,profile,now)` succeeds only for the still-current unexpired claimant and atomically stores the profile; `clear(actor,state)` applies only to that attempt. `unlink(actor)` removes the local profile and invalidates outstanding work atomically; it does not delete the authorization record from Nyaitter Settings. Retire expired attempts and profile data on account deletion. The synthetic test's in-memory implementation is not a production store.
- Keep raw callback query values out of logs and metrics. Never give the browser the app secret or store in browser storage. The only saved data after success are the verified identifier, display name, and handle for the host actor. Do not use the Nyaitter numeric display ID as the authoritative host account identity or as permission to access any other user data.

Server contract: `/nyaitter-auth/initiate` receives the existing S256 fields and `/nyaitter-auth/token` receives the matching verifier, both with app ID and app credential. The only requested scope is `profile:read`. Current Server provides the profile on exchange and issues no access token without `continuous_access`, so the link does not call `userinfo`, request continuous access, or store a token.

This implementation needs a real registration, callback allowlist, credentials, and host actor/atomic storage wiring to be enabled. The packaged test build does not enable any of them.
