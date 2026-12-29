# Agent Handbook

Reference for coding agents working on the Pokemon Soullink Tracker.
Update the Handbook for any major changes.

## Project Overview

- React 19 + TypeScript single-page app built with Vite.
- Main entry points are `src/main.tsx` and `src/App.tsx`.
- The app uses Supabase Authentication and PostgreSQL.
- Core product flow:
  - users sign in
  - newly registered users personalize their non-account preferences before continuing
  - users create or open trackers
  - trackers manage team, box, graveyard, rules, level caps, rival caps, fossils, and run stats
  - owners can invite members or guests and optionally expose trackers publicly in read-only mode

## Key Directories

- `src/App.tsx`: route shell, authentication gates, and lazy-loaded route boundaries
- `src/app/`: shared auth/profile/list session and home, account, ruleset, and tracker route controllers
- `src/components/pages/TrackerPage.tsx`: tracker editing state, settings, and tracker modal orchestration; mounted only for a resolved tracker route
- `src/components/`: UI components and modal flows
- `src/components/images/`: shared image and sprite renderers
- `src/components/tracker/`: reusable tracker cards and player column headers
- `src/components/ui/`: general-purpose UI components
- `src/services/backend/`: Supabase client and authentication abstraction
- `src/services/repos/`: profile and tracker repositories, realtime subscriptions, RPC calls, and row-to-domain mapping
- `src/services/`: tracker/ruleset operations, search helpers, sprite resolution, and state initialization
- `src/data/`: static and generated data such as game versions, rulesets, Pokemon names, type data, and evolutions
- `src/locales/`: translation dictionaries for German and English
- `src/types/database.ts`: generated Supabase database types
- `src/types/domain.ts`: shared domain types for trackers, rulesets, Pokémon links, stats, and user settings
- `src/styles/index.css`: global stylesheet and Tailwind entry point
- `supabase/migrations/`: PostgreSQL schema, functions, triggers, RLS policies, grants, and realtime configuration
- `supabase/seed.sql`: deterministic local development data
- `public/`: static images, fonts, sprite assets, and the service worker
- `config/`: Tailwind configuration
- `docs/privacy/`: privacy research and operational notes
- `scripts/supabase/`: local test orchestration, type generation, and deployment verification
- `scripts/pokeapi/`: Pokémon, location, and item dataset generators and their shared static PokeAPI client
- `tests/bundle/`: production bundle smoke tests and their Playwright configuration
- `docker/`: Nginx configuration, maintenance page, and container entrypoint

## Runtime and Commands

- Install dependencies: `npm install`
- Start the app: `npm run dev`
- Start local Supabase: `npm run supabase:start`
- Stop local Supabase: `npm run supabase:stop`
- Reset and reseed local Supabase: `npm run supabase:reset`
- Run database tests: `npm run supabase:test`
- Regenerate database types: `npm run supabase:types`
- Create a database migration: `npm run supabase:migration:new -- <name>`
- Create a production build: `npm run build`
- Validate production bundle boundaries and run browser smoke tests with a mocked backend: `npm run test:bundle`
- Run application unit and component tests: `npm run test:unit`
- Run the local Supabase browser suite with seed resets before and after: `npm run test:e2e`
- Run Playwright against an already prepared local stack without resetting it: `npm run test:e2e:run`
- Preview the build: `npm run preview`
- Lint the project: `npm run lint`
- Format the repo: `npm run prettier`
- Check formatting: `npm run prettier:check`
- Regenerate Pokemon datasets from PokeAPI: `npm run generate-pokemon`

## Environment Notes

- Production deploys from published stable releases. See [release validation and operations](docs/production-operations.md).
- Same-version production transfers use `scripts/supabase/export-production.sh`, `import-production.sh` and `verify-production-copy.sh` on the respective Docker Compose hosts. Follow the offline cutover procedure in the operations document. The scripts require matching schema/service manifests and migration ledgers, a distinct empty target, and a checksum-verified owner-only transfer archive. Application and Auth rows are restored in one transaction with pre-commit verification. Storage, unsupported Auth features and newly owned sequences require a separately rehearsed scope expansion. The disposable PostgreSQL integration test runs with `bash scripts/supabase/tests/production-copy.integration.sh` and complements a full Supabase rehearsal.
- Production maintenance uses `scripts/supabase/production_maintenance.py` and opt-in host timers for encrypted database/Auth backups every 12 hours, 14-day offsite expiry and seven-day log retention. Follow the deployment and restore rehearsal in [production operations](docs/production-operations.md). Keep Storage Box recovery identities off the production host, treat the completion marker as part of each backup set, and inventory additional log sinks and provider retention before rollout. The privacy policy remains a draft pending deployment and retention verification.
- Local development is expected to use the local Supabase stack.
- Copy `.env.example` to `.env` for local work.
- Production builds require `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
- Only the Supabase URL and publishable/anon key belong in the Vite client environment. Never expose the service-role key or database password.
- The browser client is created lazily in `src/services/backend/supabase.ts`.
- External image consent is the nullable profile preference `allow_image_loading` (domain `allowImageLoading`): null prompts, false declines, true permits. `ImageLoadingContext` defaults to blocked; `SpriteImage` blocks external sprite sources until consent is granted; local images remain visible without consent. Blocked images preserve component-specific fallbacks. Only explicitly declined external images without a fallback render a clickable settings button; missing/failed images and unknown consent still have no generic fallback. Absolute same-origin image URLs count as local. `ImageConsentContext` exposes the effective decision, modal state, and opener; `useImageLoading()` remains boolean. The central consent modal requires an initial choice, supports closing without changes when opened manually, and uses a portal above existing dialogs while preserving drafts. Image consent precedes the initial display-name prompt. The footer opener appears only for guests on TrackerPage; both guests and accounts can use blocked-image buttons. Avoid nesting these buttons inside selection buttons. Account Settings can withdraw consent immediately. Only enable the sprite service worker/cache after consent; withdrawal removes its registration and cache. Anonymous public-tracker choices use `sessionStorage` (`soullink:allowImageLoading`) for the browser tab session, separately from account preferences. Keep the privacy modal informational, opened only by the information link beside “Stay signed in” on login and registration, and separate from image consent.
- Supabase authentication uses chunked, host-only cookies via `authCookieStorage.ts` (`SameSite=Lax`, `Secure` on HTTPS). Login and registration default to browser-session cookies; “Stay signed in” opts into 90-day persistent cookies. Keep this choice through email confirmation and token refresh. Legacy auth localStorage entries migrate to cookies and are removed. Cookies must be JavaScript-readable for the browser Supabase client; HttpOnly authentication requires a server layer.
- Account Settings requests sign-in email changes through Supabase Auth. Both the local CLI and self-hosted Auth override require confirmation at the new address only. The localized confirmation link returns to `/account`, and the app displays the email from the resulting Auth session.
- New registrations set `personalization_completed: false` in Supabase Auth user metadata. Authenticated routes redirect those users to `/personalize`; completing the page updates the marker to `true`. Existing accounts without the marker are treated as complete. `UserPreferenceSections` in `UserSettingsPage.tsx` is the single definition used by account settings and personalization. Personalization suppresses the automatic image-consent modal, presents consent as a final checkbox, and reuses `ImageConsentModal` with an additional confirmation heading when continuing unchecked.
- Image decisions store only the latest choice, without a decision history or consent-text version. For accounts, `profiles.image_consent_updated_at` is set by a database trigger whenever `allow_image_loading` is explicitly written; ordinary profile edits must preserve it, and clients cannot set the timestamp. Guests store only `"true"` or `"false"` in the existing sessionStorage key, without a timestamp. Account and guest decisions remain separate. Release/deployment records and archived DE/EN consent texts support interpretation of account timestamps; old open tabs mean a timestamp does not uniquely identify the displayed release. See `docs/privacy/Privacy_Policy_Draft.md` for the documentation procedure.
- Pokémon image presentation is stored in `profiles.pokemon_image_style` as `artwork`, `mixed`, or `sprites`. `mixed` is the default and uses artwork in team/box views and sprites elsewhere. `PokemonImageStyleContext` applies the account preference throughout the app. Generation-specific sprites are ignored and their toggle is disabled while `artwork` is selected.

## Data Model

- `auth.users`: Supabase Auth identities and sessions.
- `public.profiles`: application profile and user preferences, keyed by the Auth user UUID.
- `public.trackers`: tracker metadata such as title, players, game version, ruleset, and public visibility.
- `public.tracker_members`: owner/editor/guest membership and per-user tracker settings.
- `public.tracker_states`: JSONB tracker state plus schema version, optimistic-lock revision, and computed summary.
- Pokemon links inside tracker state use globally unique UUID strings across team, box, and graveyard. Tracker-state schema version 3 retains this invariant and validates the canonical state shape.
- `public.rulesets`: user-owned custom rulesets, keyed by `(owner_id, id)`.
- Tracker creation, invitations, member removal, and revision-aware state updates use PostgreSQL RPC functions.
- Supabase Realtime subscriptions keep tracker metadata, membership, state, and rulesets synchronized.
- Row Level Security and grants are the authorization boundary. Public trackers are selectable anonymously; guests remain read-only.

When changing tracker shape, add a database migration, update state schema/version handling, regenerate `src/types/database.ts`, and update default-state helpers. Legacy state conversion belongs in idempotent SQL migrations. `src/services/init.ts` supplies new-tracker defaults and explicit player-stat resizing; `src/services/backend/supabaseTrackerMapper.ts` composes relational metadata and reconciles current game cap templates into a trusted `AppState`. Never repair individual persisted fields on load. Failed initial loads remain non-writable and expose retry. Create new Pokemon-link IDs through `src/services/linkIds.ts`.
The canonical-state migration follows the death-attribution migration and also converts existing noncanonical schema-v3 documents; already canonical v3 rows remain unchanged on rerun. Schema v3 requires explicit graveyard `isLost`, tracker settings, stats, item/fossil arrays, and `runStartedAt`. New graveyard writes must set lost/death status explicitly. The deprecated censor boolean is no longer accepted. Deferred constraints enforce player-array counts; any deliberate count change must update metadata and resized state in one transaction. The migration preserves UUIDs and extensions and aborts unsafe conversions with tracker IDs and field paths. Deploy the v3 database migration before the frontend; stale writes fail validation or revision checks.

Tracker selection is driven by the URL, not shared active-tracker state. `src/app/TrackerRoute.tsx` resolves access before mounting the editor, keyed by tracker ID. Keep tracker loading, autosave, and modal effects inside that route boundary; home and account pages must not load a remembered tracker's state. Settings permissions control rendering and must not trigger search-parameter navigation from an effect. `useActiveTracker` flushes pending debounced edits on ordinary unmount; successful delete/leave flows navigate home with replacement, suspending and discarding pending writes before the operation and resuming on failure.

Tracker state subscriptions restart with backoff when they do not reach `SUBSCRIBED`; the disconnected banner also offers a manual restart. Reconciliation reads and state saves have a 15-second request deadline so a stalled request can surface an error without leaving the editor in `resyncing`. Keep local dirty state and optimistic revision checks intact when changing this recovery flow.

Tracker game IDs resolve explicitly to an official game, `custom`, or an unsupported game. Unsupported IDs remain visible on Home and cannot open the editor. Do not substitute a different game's caps or regions. Official trackers reconcile their caps against the game templates and use regional location suggestions. Custom trackers store ordered cap definitions, use free-text locations without autocomplete, and keep the full Pokémon and item catalogs enabled. Their cap definitions survive resets. Only the explicit cap editor can change definitions, through `update_tracker_state_with_custom_caps` with the current revision. Preserve completed and revealed flags by ID for retained caps. Queue the edit after normal autosaves and keep its draft until saving succeeds. Only arena caps determine custom completion and progress in the UI and database summary. Before rollout, audit production game IDs with `select game_version_id, count(*) from public.trackers group by game_version_id order by game_version_id;` and resolve any legacy IDs explicitly. Deploy both custom tracker migrations before the frontend.

Dialogs register their cancel action through `useFocusTrap`. Escape goes to the topmost active dialog, including dialogs that must stay open because they require a choice or have cancellation disabled. Use a higher Escape priority for dialogs above the standard overlay. Suggestion inputs consume Escape while their suggestions are open, so the surrounding dialog keeps its draft.

Production chunk groups use Vite's `build.rolldownOptions.output.codeSplitting` with strict execution order. React, Supabase, i18n, and the three large generated datasets have separate cacheable chunks. Keep wiki preferences in `src/utils/wikiPreferences.ts`; importing Pokémon URL lookup helpers into the app session would eagerly load the Pokémon dataset. Registration is eagerly loaded with login. All UI inside the tracker, including Settings, search, and ruleset saving, is eagerly imported by TrackerPage to avoid interaction-time loading screens. Keep the tracker route itself lazy. Tracker creation is eagerly imported by the home route as well. `scripts/check-bundle.mjs` checks the build manifest for missing imports, static chunk cycles, the 500 kB chunk budget, and dataset/lazy-UI boundaries.

## Localization Rules

- Shared page width containers and the footer live in `src/components/layout/`. Use `PageLayout` with the appropriate width variant. It renders one footer outside its content card by default; tracker settings, account, legal pages, loading, and tracker-not-found views use `showFooter={false}`. The footer scrolls with the page. Login, registration (including confirmation), and password reset use `compactFooter` to omit the disclaimer.
- `/legalnotice` and `/privacypolicy` are public routes; they must remain accessible without authentication. The legal notice contains the operator address and contact details, with labels in the `legalNotice` translation namespace. The privacy policy renders the German-only draft from `src/locales/privacyPolicy.de.ts`, including when the UI is English. The operator has confirmed a Hetzner app server in Germany, a concluded Hetzner data processing agreement (AVV), and Hetzner SMTP for system emails. Keep its `lang="de"` declaration and visible draft/open-points notice until the remaining production retention, SMTP service details, backup, consent evidence, and transfer details are confirmed; research notes live in `docs/privacy/Privacy_Policy_Draft.md`. Footer translations live in the shared `footer` namespace.

- The UI supports German and English.
- Prefer translation keys over inline user-facing strings.
- When adding or changing UI copy, update both `src/locales/de.ts` and `src/locales/en.ts`.
- Keep labels, button text, and validation messages aligned across both locales.

## Coding Conventions

- Prefer functional React components and typed props.
- Extend `types.ts` or local interfaces instead of introducing `any`.
- Use the `@/` alias for imports from the project root.
- Keep data-fetching and Supabase mutation logic in `src/services/` rather than inside UI components.
- Use the generated database types and repository mappers rather than passing Supabase rows directly into UI state.
- Preserve optimistic concurrency through the `tracker_states.revision` flow.
- Reuse existing helpers for sanitizing player names, rules, tags, and state shape.
- Preserve read-only behavior for public trackers and guest users.

## Product-Specific Guardrails

- Game version data in `src/data/game-versions.ts` drives badges, level caps, rival caps, and generation limits.
- Rulesets can be presets or user-owned custom entries; do not treat presets as editable.
- Tracker creation and membership management are implemented in `src/services/trackers.ts`.
- Ruleset persistence is implemented in `src/services/rulesets.ts`.
- Tracker persistence and realtime subscriptions are implemented in `src/services/repos/supabaseTrackerRepository.ts`.
- Profile persistence is implemented in `src/services/repos/profileRepository.ts`.
- Tracker items and fossils are stored as one `ItemEntry`/`FossilEntry` per physical item. Identical entries (duplicates are possible for fossils with "Infinite Fossils") are merged only for display via `src/services/items/itemGroups.ts` (item/fossil tracker and search modal); edit mode shows the ungrouped entries. Revived fossils count as used. Item/fossil names, sprites, statuses and group summaries come from `src/services/items/itemDisplay.ts`; both views render cards with `src/components/tracker/ItemGroupCard.tsx` and `PlayerColumnHeader.tsx`.
- Item names come from PokeAPI; `scripts/pokeapi/generate-items.mjs` adds `versionNames` and `aliases` from the PokéWiki version files for items renamed between games. `getItemName`/`resolveItemDisplay` show the name of the tracker's game, and item search matches all aliases. Pass the tracker's `gameVersionId` when displaying or searching items. Fix wrong PokeAPI names with `MANUAL_NAME_OVERRIDES` in the generator, not by editing `src/data/items.ts`.
- The graveyard and the tracker search modal render linked Pokémon with `src/components/tracker/PokemonPairCard.tsx`.
- The evolution modal matches the selected player's tracked item slugs against the evolution methods allowed for the current game. It shows matching Item Tracker cards below the selected evolution and selects the first usable item by default only when the evolution has a single method. The player can change or clear the item selection. Evolution and optional item use are applied in the same tracker state update, after verifying the source Pokémon and item availability.
- Link deaths and restores use `src/services/linkLifecycle.ts`. Tracker-state schema version 3 stores `deathPlayerIndex` on dead links; restoring moves the link to the box and subtracts one death only from that player. Legacy dead links have no attribution and require player selection when restoring. Lost encounters remain deletable and cannot be restored.
- Local demo data is maintained in `supabase/seed.sql`; keep it deterministic and compatible with the latest migrations.
- Do not bypass RLS with client-side assumptions or add service-role credentials to frontend code.
- Generated Pokemon datasets in `src/data/` should be regenerated by script when possible instead of edited manually.

## Validation Checklist

- CI runs formatting, lint, unit coverage and production bundle smoke tests alongside a separate local Supabase job. The database job resets once before pgTAP and Playwright and stops the disposable stack afterwards. Use isolated tracker fixtures for browser mutations.
- Run `npm run build` after meaningful code changes.
- Run `npm run prettier:check` if formatting might be affected.
- Run `npm run supabase:test` after changing migrations, RLS policies, grants, triggers, or RPC functions.
- Run `npm run supabase:types` after changing the database schema and commit the generated type changes.
