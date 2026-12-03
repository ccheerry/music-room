# Music Room

## Description

Music Room is a **collaborative mobile application** for sharing music in real time. Several users join the same event or playlist and interact with it simultaneously, with the backend acting as the single source of truth.

The application is built around three features:

- **Music Track Vote** — live events where participants vote for tracks; the most voted song moves up the queue and plays first. Events can be public or private, and voting rights can be restricted by invitation, location or time window.
- **Music Control Delegation** — playback control (play, pause, skip) can be delegated to other users under per-device licenses.
- **Music Playlist Editor** — playlists edited collaboratively in real time by several users at once.

Across all features, the application provides full authentication (email/password with validation and recovery, plus OAuth login and account linking), user profiles with granular visibility, integration with a music provider (Deezer) for search and playback, a documented REST API, and real-time synchronization across devices with proper conflict handling. Security matters: users only access their own data, every action is logged, and all secrets stay out of the repository.

Four extensions are implemented on top of that:

- **Web responsive** — the same code exported to the web (`make web`). On windows at least 1024 px wide the Events and Playlists tabs show the list and the picked item side by side.
- **Free vs Paid** — two offers, switched from Profile > Plan (the checkout is a demonstration: no payment is taken). Creating playlists, location licenses and more than three events need Premium; editing playlists shared with you and voting stay free. One server-side guard decides and answers `403 PREMIUM_REQUIRED`, which opens the offers in the app. Downgrading keeps existing data.
- **Offline mode** — events and playlists already seen stay readable offline (stored for 7 days). Playlist edits made offline go to an outbox shown on screen and are replayed in order on reconnect; each carries an `Idempotency-Key`, so a replay never applies twice. Previews of a playlist can be downloaded to play without a connection. Votes need a connection.
- **iBeacon** — an event can carry a kind of music and a beacon identity (UUID, major, minor). With "Find events nearby" on in Settings, an Android phone in the foreground that picks up the beacon shows the event, what is playing and how many tracks wait (`GET /events/nearby`).

## Stack

| Layer | Technology | Why |
|---|---|---|
| Language | TypeScript (strict) everywhere | One language and one set of types for the API, the app and their contract |
| Mobile | React Native + Expo (Expo Router), TanStack Query, Zustand, react-hook-form, expo-audio, expo-secure-store, expo-auth-session, expo-file-system, react-native-ble-plx | One code base for Android, iOS and the web; the app only caches and renders server state |
| Backend | Node.js 22+, Fastify with the zod type provider, Socket.IO, pino | One zod schema validates, serialises and documents each route; Socket.IO gives rooms, acknowledgements and reconnection |
| API style | REST over JSON for every change, Socket.IO for broadcasts | A single write path to validate, limit, log and document; JSON is native to both sides and to Swagger |
| Database | PostgreSQL 16 through Prisma | Transactions, unique constraints and row locks solve the concurrency cases; typed queries and migrations |
| Auth | argon2id, short-lived JWT access tokens, rotating refresh tokens, Google and Facebook verified server-side | Stateless requests, revocable sessions, no provider secret in the app |
| Mail | Nodemailer; Mailpit captures every mail in development | Verification and reset mails can be read locally at `http://localhost:8025` |
| Music | Deezer public API (30 s previews), always proxied and cached by the backend | Search and playable previews without a paid account; the SDK only plays sound, every rule is ours |
| Tests | Vitest, socket.io-client, fast-check, jest-expo, Testing Library, Maestro | Unit, integration against a real database, socket, property-based and component tests |
| Load | Artillery (HTTP + Socket.IO) | Both protocols in the same scenario |

The repository is an npm workspaces monorepo:

- `apps/api` — REST API and Socket.IO server
- `apps/mobile` — Expo application
- `packages/shared` — zod schemas shared by both sides: every request, response and socket payload is defined once here

## Requirements

- Node.js 22 or later, with npm
- Docker with Compose
- `make`
- An Android or iOS device or emulator; Android Studio or Xcode for the development build
- Optional: a Google Cloud OAuth client and a Meta app for social login (everything else works without them)

Nothing is vendored: every dependency is downloaded by `make install`.

## Setup

```bash
make dev                # api in watch mode + Expo dev server
```

The first `make` command that needs it creates `.env` from `.env.example` with a random `JWT_SECRET`; edit it afterwards for the optional values described below. An existing `.env` is never overwritten. To create it by hand instead, copy `.env.example` and set `JWT_SECRET` to the output of `openssl rand -base64 48`.

`make dev` runs `make setup` first, which only does what is missing: installs the dependencies when `package-lock.json` changed, builds `packages/shared`, generates the Prisma client, starts Postgres and Mailpit, applies pending migrations and loads the demo data into an empty database.

The shortest way to a running backend, with the API in Docker as well:

```bash
make install up seed
```

`make up` runs the API in Docker instead, on the same port 3000. `make dev` stops that container before starting the watch-mode API, so switching from `make up` to `make dev` needs nothing else; the other way round, stop `make dev` first. The container applies pending migrations by itself when it starts, so `make install up` is enough on a clean machine; `make seed` then adds the demo data.

`.env.example` lists the variables to set. `.env` is git-ignored, and the API refuses to start if a required variable is missing or malformed.

| Variable | Purpose |
|---|---|
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Account and database created by the Postgres container |
| `DATABASE_URL` | PostgreSQL connection used from the host (`make dev`, `migrate`, `seed`, `test`) |
| `HOST` / `PORT` / `LOG_LEVEL` | Listen address (default `0.0.0.0`), port (3000) and log level |
| `NODE_ENV` | `development` (default), `test` or `production` |
| `TEST_DATABASE_URL` | Optional, database used by the API tests (default: `DATABASE_URL` with `_test` appended) |
| `JWT_SECRET` | Access token signature: at least 32 random characters (`openssl rand -base64 48`). The old example value and repetitive strings are refused |
| `CORS_ORIGINS` | Browser origins allowed to call the API (Expo Web), comma-separated |
| `RATE_LIMIT_MAX` | Requests per minute for one user, or one address when logged out (default 300) |
| `AUTH_RATE_LIMIT_MAX` | Requests per 15 minutes for one address on each of login, sign-up, resend and forgot password (default 30) |
| `ACTION_LOG_RETENTION_DAYS` | Action log rows older than this are deleted every hour (default 90) |
| `TRUST_PROXY` | `true` when the API runs behind a reverse proxy, so limits use the real client address |
| `SMTP_HOST` / `SMTP_PORT` | Mail server (Mailpit in development) |
| `SMTP_USER` / `SMTP_PASS` | Login for a real SMTP server such as Gmail (app password); empty for Mailpit |
| `MAIL_FROM` | Sender of verification and reset mails |
| `APP_LINK_URL` | Base of the optional link next to the reset code in mails: `musicroom://` for a build, `exp://<lan-ip>:8081/--/` for Expo Go. Empty: `make dev` fills in the Expo Go link with the detected IP, `musicroom://` elsewhere |
| `GOOGLE_CLIENT_IDS` | Accepted audiences for Google id tokens, comma-separated (web, iOS, Android client ids) |
| `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` | Facebook token verification |
| `EXPO_PUBLIC_API_URL` | Backend URL forced into the app. Empty: port 3000 on the machine serving the app |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / `_IOS_` / `_ANDROID_` | Google client ids used by the app |
| `EXPO_PUBLIC_FACEBOOK_APP_ID` | Facebook app id used by the app |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Maps SDK for Android key for the event map; iOS uses Apple Maps and Expo Go ships its own key |

Social login is optional: while the server variables are empty, `/auth/google` and `/auth/facebook` answer `503 SOCIAL_DISABLED`, and the app hides the buttons when its own ids are empty.

## Running

| Service | Address |
|---|---|
| API | `http://localhost:3000/api/v1` |
| API documentation (Swagger) | `http://localhost:3000/docs` |
| Same contract as a file | `docs/openapi.json` |
| Socket.IO contract | `docs/API_REALTIME.md` |
| Captured mails (Mailpit) | `http://localhost:8025`, on the development machine only |

Postgres (5432) and Mailpit (1025, 8025) are bound to `127.0.0.1`, so they are not reachable from the network; only the API port is. Verification and reset codes are therefore read in Mailpit on the development machine, and the 6-digit code is typed in the app on the phone.

The app finds the API by itself: with `EXPO_PUBLIC_API_URL` empty it calls port 3000 on the machine that serves it, the dev server's IP on a phone (Expo Go or a development build) and the page host in a browser, so a change of network needs no change of configuration. The address can still be overridden at runtime from the **Settings** screen, which also tests the connection; only an override is stored, and resetting it returns to the detected address.

To open the app:

- **Expo Go**: run `make dev` (or `make mobile` when the API runs in Docker) and scan the QR code with Expo Go, or press `a` for an Android emulator.
- **Development build** (needed for social login): install it once (see below), then run `make mobile-dev` and press `a`, or scan its QR code with the phone's camera. Over Wi-Fi the app reaches the API through the dev server's IP; over USB, `adb reverse tcp:3000 tcp:3000` lets it reach `localhost`.
- **Web build**: `make web` exports the web app and serves it on `http://localhost:8081` (keep that origin in `CORS_ORIGINS`). The backend address can be changed in Settings.
- **Browser preview**: `npm -w @music-room/mobile run web` (with the `.env` values loaded, as the Make targets do), or press `w` in a running Expo server, then open `http://localhost:8081`. It is a development preview of the same code, with the limitations listed at the end of this file.

`make seed` creates four verified accounts, all with the password `musicroom1`: `alice@musicroom.local`, `bob@musicroom.local`, `carol@musicroom.local` and `dave@musicroom.local`. Alice is friends with Bob and Carol, Dave has a pending request to Alice. Alice owns the event "Friday party" (Bob invited) and the playlist "Road trip" (Bob is a member, only members edit). Alice and Bob are on the Premium plan, Carol and Dave on the Free one.

New accounts start on the Free plan. Creating a playlist or an event with a location license needs Premium: switch in **Profile > Plan > Premium** (a demonstration, nothing is paid), or log in as Alice or Bob.

### The app

The app follows one design language on Android and iOS: platform system type on a fixed scale, a near-black or white ground that follows the system appearance, one violet accent kept for what can be pressed, the user's own marks (their vote, their avatar) and live progress, and native icons (SF Symbols on iOS, Material Symbols on Android and web, through `expo-symbols`). Each tab has a large title with its actions (new event or playlist, settings). On windows at least 600 dp wide (tablets) a navigation rail replaces the tab bar, the mini player becomes a full-width bar and the content is a centred column. From 1024 dp (desktop browsers, landscape tablets) the Events and Playlists tabs show the list and the picked item side by side.

The app has five tabs:

- **Events** (Music Track Vote): discover, invited and own events, each led by the cover of the track playing (or of the next one); create one, suggest tracks, vote, follow the ranked queue live. A location event is placed by tapping a map (or from the phone's position) with its radius drawn around it. The owner's phone plays the current track; the server advances to the most voted track when a preview ends.
- **Playlists** (Music Playlist Editor): own, shared and public playlists, each led by the cover of its first track; tracks are numbered with their duration; add tracks, drag them to reorder (handle on the right) and swipe left to remove, while others do the same; screen readers get "move up", "move down" and "remove" actions; "Play" plays the playlist in order on this phone.
- **Search**: Deezer search; tapping a result plays its 30 second preview in the mini player, which floats above the tabs.
- **Control** (Music Control Delegation): devices this user may control, with a remote (play, pause, next, previous, volume) for each.
- **Profile**: the three profile tiers and music preferences, plus friends, devices and their grants, linked accounts, password and log out.

Every feature except three works in Expo Go. Social login and beacon scanning need the development build. Email confirmation and password reset need no link: the 6-digit code from the mail is typed in the app. The reset mail also carries an optional link; with Expo Go, leave `APP_LINK_URL` empty and `make dev` sets `exp://<lan-ip>:8081/--/` so it opens the app.

### Development build

The development build is the app compiled with its own id, `com.ccheerry.musicroom`, and the URL schemes the OAuth providers redirect to (`com.ccheerry.musicroom:/oauthredirect` for Google, `fb<app id>://authorize` for Facebook). The native projects are generated from `apps/mobile/app.json` and `apps/mobile/app.config.ts` and are not committed.

- Android: Android SDK with `ANDROID_HOME` set, then `make mobile-android` with a phone in USB debugging or an emulator running. It builds, installs and starts Metro.
- iOS on macOS: Xcode, then `make mobile-ios` with the iPhone plugged in. A free Apple ID is enough to run it on your own iPhone.
- iOS without a Mac: EAS Build compiles it in the cloud (`apps/mobile/eas.json`, profile `development`) and needs an Apple Developer account. Only the `EXPO_PUBLIC_` values are sent to EAS, never the server secrets:

  ```bash
  cd apps/mobile
  npx eas-cli login
  npx eas-cli init                      # links the project to the Expo account
  npx eas-cli device:create             # register the iPhone: open the link on it
  grep '^EXPO_PUBLIC_' ../../.env > /tmp/eas.env
  npx eas-cli env:push --environment development --path /tmp/eas.env
  npx eas-cli build --profile development --platform ios
  ```

  Install the build from the link EAS prints, then run `make mobile-dev` and open the app: it finds the dev server on the same network.

Registering the build with the providers:

| Provider | Where | Values |
|---|---|---|
| Google | Google Cloud console, *Google Auth Platform → Clients*: one Web, one Android and one iOS client | Android: package `com.ccheerry.musicroom`, SHA-1 of the debug key `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`. iOS: bundle id `com.ccheerry.musicroom` |
| Facebook | Meta for Developers, app with Facebook Login, *Settings → Basic → Add platform* | Android: package `com.ccheerry.musicroom`, class `com.ccheerry.musicroom.MainActivity`, key hash `Xo8WBi6jzSxKDVR4drqm84yr9iU=`. iOS: bundle id `com.ccheerry.musicroom` |
| Google Maps (optional) | Google Cloud console, enable *Maps SDK for Android*, create an API key restricted to the Android app | Same package and SHA-1 |

The three Google client ids go in `GOOGLE_CLIENT_IDS` (API) and in the matching `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` (app); the Facebook app id in `FACEBOOK_APP_ID` and `EXPO_PUBLIC_FACEBOOK_APP_ID`, the secret only in `FACEBOOK_APP_SECRET`. Rebuild the app after changing an `EXPO_PUBLIC_` value that ends up in the native config (Facebook id, maps key), or the app icon and splash (`apps/mobile/assets/images`, generated from the SVG sources there). For the browser preview, Google sign-in also needs `http://localhost:8081` in the Web client's authorised JavaScript origins and redirect URIs.

### Make targets

```bash
make           # list every target (same as make help)
make install   # install every workspace, build shared, generate the Prisma client
make up        # start postgres, mailpit and the api in Docker (migrations applied on start)
make down      # stop the Docker stack
make setup     # install, migrate and seed whatever is missing (postgres and mailpit in Docker)
make dev       # setup, stop the api container, then api in watch mode + Expo
make migrate   # apply Prisma migrations
make seed      # load demo data
make test      # shared, api and mobile test suites
make coverage  # coverage of shared and api, fails under 80 %
make audit     # npm audit of the API dependencies, no tracked .env file
make lint      # eslint + prettier check + type check
make format    # fix formatting
make docs      # export docs/openapi.json (database up)
make mobile          # Expo dev server for Expo Go
make web             # export the web app and serve it on port 8081
make mobile-dev      # Expo dev server for an installed development build
make mobile-android  # development build on an Android device or emulator
make mobile-ios      # development build on an iPhone (macOS + Xcode)
make loadtest  # Artillery scenarios, reports in loadtest/reports
make clean     # stop Docker and remove builds
make fclean    # also remove volumes, local images and node_modules
```

## Testing

- `make test` runs unit tests, integration tests against a real PostgreSQL (start it with `docker compose up -d postgres`), socket tests and mobile component tests.
- The API tests never use the development database. They run on `TEST_DATABASE_URL`, by default the same server with `_test` appended to the database name (`musicroom_test`). Every run creates it if needed, applies the migrations and empties it; the runner refuses to start if it points to `DATABASE_URL`.
- External services are replaced at their boundary in tests: the Deezer HTTP client and the Google / Facebook verifiers.
- Concurrency is tested explicitly: simultaneous votes from many users, duplicated votes, simultaneous playlist moves, and random operation sequences from several clients (property-based) checking that the playlist order is always consistent.
- Plans, offline replay and beacons have their own integration tests: gated routes as free and premium users, parallel event creation against the free cap, duplicated and parallel idempotency keys, beacon lookup for owners, guests and strangers.
- A generated test calls every route as a stranger and expects `401`, `403` or `404`; it fails when a route is added without a rule.
- `docs/openapi.json` is compared with the running API by a test: run `make docs` after changing a route.
- `make coverage` reports coverage and fails under 80 %.
- `make loadtest` runs the load scenarios against a running stack (`make up`); it writes its users into the database of `DATABASE_URL` and removes them at the end. `LOADTEST_RATE` (new users per second, default 20), `LOADTEST_USERS` (accounts the seed creates, default 2000) and `LOADTEST_TARGET` can be passed to `make`. Method and results are in `docs/RAMP_UP.md`.
- `apps/mobile/.maestro` holds five end-to-end flows for Maestro (sign up and verify, log in, vote, edit a playlist, delegate control); they need a device or emulator with the app installed and are not part of `make test`.

## Documentation

| File | Content |
|---|---|
| `docs/openapi.json` | REST contract: every route, input, output and example (also served at `/docs`) |
| `docs/API_REALTIME.md` | Socket.IO contract: rooms, events, payloads, errors |
| `docs/SECURITY.md` | Threats considered, protection in place, remaining risk |
| `docs/RAMP_UP.md` | Load test method, machine, measured capacity of the three services |

## Architecture

- The server is the single source of truth. The app sends intents and renders the state the server returns; no ordering, scoring or permission logic lives in the app.
- Every mutation is a REST call. After it commits, the new state is broadcast to the matching Socket.IO room, and every state message carries a `version`.
- Votes are rows keyed by `(track, user)`, so a vote cannot be counted twice; the queue order is computed, never stored.
- The event playback clock lives on the server (`currentEntryId`, `currentStartedAt`). Skipping names the entry the caller saw playing, so two simultaneous skips advance one track.
- Playlist positions are fractional keys. Each operation locks the playlist row, names entries by id, and rewrites a single row. An operation on an entry that no longer exists returns `409` with the current state.
- Event broadcasts are coalesced to at most one every 200 ms per event.
- Socket.IO rooms: `user:<id>` and `device:<id>` are joined on connection; `event:<id>`, `playlist:<id>` and `remote:<deviceId>` (the controllers of a device) are joined with `room:join`, which asks the owning module whether the user may see the resource.
- Device control: a controller sends `device:command`, the server checks the grant and relays it to the device, which reports `device:status` back to its controllers. Revoking a grant or ending a friendship removes the controller from the room immediately.

## Project structure

```
apps/
  api/
    prisma/            schema, migrations, seed
    src/
      app.ts           Fastify instance
      server.ts        entry point
      config/          environment schema
      plugins/         auth, swagger, action log, errors
      lib/             small helpers (tokens, cache, distance, limits, social verifiers)
      mail/            mail sender
      modules/         health, auth, social, me, users, friends, catalog,
                       events, playlists, devices, plans (routes and service),
                       realtime (Socket.IO server)
    scripts/           OpenAPI export, load test data
    test/              integration, socket and concurrency tests
  mobile/
    app/               Expo Router screens
    assets/images/     app icon, splash and brand mark (SVG sources and their PNGs)
    src/               api client, features, realtime, hooks, stores, components,
                       constants (theme: palette, type scale, spacing)
    test/              component and unit tests
    .maestro/          end-to-end flows
packages/
  shared/              zod schemas, DTO types, socket event map
loadtest/              Artillery scenarios
docs/                  OpenAPI file, Socket.IO contract, security notes, load test report
```

## Security

- Passwords hashed with argon2id; mail codes are single-use and stored hashed.
- Email confirmation and password reset use a 6-digit code typed in the app. It only counts for the address it was sent to (stored hashed with the account id), expires after 1 hour, is replaced by any newer code and stops working after 5 wrong tries, on top of the per-address rate limit; an unknown address gets the same answer as a wrong code.
- Refresh tokens rotate on every use; reusing an old one revokes the whole session family.
- Every body, query, parameter, socket payload and external response is validated with zod.
- Errors follow `{ error: { code, message } }` and never include stack traces. Private resources answer `404` to users without access, and authentication endpoints do not reveal whether an account exists.
- Every route has a request budget per user (per address when logged out); login, sign-up and mail routes each have a stricter one per address, mails are limited per mailbox, and repeated login failures lock the email for a growing delay.
- Changing or resetting a password logs the other devices out.
- Security headers on every answer, 100 KB body limit, CORS limited to the configured origins.
- Losing access (invitation withdrawn, resource made private, control revoked or expired) removes the user from the live room at once.
- Every action is stored in an action log with user, platform, device and app version. Rows are written in batches from a bounded buffer.
- Secrets live only in `.env`; none are committed.
- Plan limits are enforced by the server only; the event cap holds under parallel requests (one lock per user).
- Replayed playlist edits are recognised by their idempotency key and applied once.

Details are in `docs/SECURITY.md`.

## Known limitations

- The web build has no map: a location event is placed at the browser's current position.
- The web build keeps the refresh token in `localStorage`: browsers have no secure store.
- Location checks trust the coordinates sent by the phone, which can be spoofed.
- Rate limits, login backoff and catalog caches are kept in memory, per API instance.
- Event playback timers and broadcast coalescing live in the API process; running several API instances needs a shared adapter (see the load test report).
- Only the owner's phone plays the event audio. The owner and friends they let control one of their devices can skip a track.
- A device is identified by user, platform and model: two phones of the same model on one account count as one device.
- On the remote, next and previous act on a playlist being played in order; they do nothing on a single track or an event.
- An event queue holds at most 200 waiting tracks, a playlist 500.
- Social login does not work in Expo Go: it needs the development build.
- The Premium checkout is a demonstration: switching plan takes no payment.
- Offline data (events, playlists, the outbox and downloaded previews) is stored on the phone unencrypted; it is wiped on log out. Votes and event changes are not queued offline.
- Beacon scanning works on Android only, with the app in the foreground: iOS hides iBeacons from Bluetooth scans unless the app uses Core Location region monitoring, which is not implemented. It needs the development build (native Bluetooth module).
