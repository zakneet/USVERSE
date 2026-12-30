@AGENTS.md

# USVERSE — notes for Claude

USVERSE is a private app for couples: two personal accounts joined into one shared space ("Our Space"). Tagline: "Your world. Your person. Your story." The owner writes in French or English; reply in the language they use.

Work on the branch `claude/usverse-main`. Commit and push after each finished piece. Open a pull request only if asked.

## Owner's rules (keep them)

- Build real, working features: no fake functionality, no dead buttons, no fake multiplayer.
- Do not write README files, architecture explanations, implementation reports, long planning documents, marketing docs or other unnecessary markdown. This file is the only exception: keep it short and up to date.
- Privacy and security:
  - Only the two partners can reach couple data. Every table has RLS; clients only read, and every write is a security-definer RPC that checks `my_couple_id()`.
  - Private notes never become visible to the partner automatically. Optional sharing needs explicit consent.
  - No surveillance: no compulsory location tracking, covert monitoring or "last seen" status. Location-based memories need explicit permission. Presence appears only inside a screen both are using (a game, the Dream House).
  - Never use relationship data to train external AI models. No secrets in frontend code: only `EXPO_PUBLIC_*` values that are safe to ship.
  - Keep account deletion, data export (`export_my_data`: add every new table to it), unpairing, closing the shared space and notification privacy working.
- No guilt mechanics. The shared universe grows with "sparks", never with streaks that punish missed days. Check-ins never diagnose or give mood scores.
- Both partners have equal powers. Gender presentation, pronouns and nicknames are optional. Copy uses the partner's name and stays free of gender stereotypes.
- Style: premium kawaii meets romantic editorial.
  - Palette: lavender, peach, cream, warm white, rose, berry, mint, soft blue, dark plum. Not all pink.
  - Light and dark themes, using the tokens in `src/design/tokens.ts`.
  - Respect reduced motion. Give every control an accessibility label.
- Every user-facing string goes through i18n (`t('…')`) in English, French and Arabic, with real right-to-left layout. Never hardcode English.

## Stack

| Area             | Packages                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App              | Expo SDK 58, React Native 0.88, React 19, expo-router 58 (typed routes, React Compiler), TypeScript 6                                                                                                        |
| Backend          | Supabase: auth, Postgres, Realtime, Storage                                                                                                                                                                  |
| State and i18n   | zustand, TanStack Query, i18next                                                                                                                                                                             |
| Motion and input | Reanimated, Gesture Handler 3 (hook API)                                                                                                                                                                     |
| 3D               | three alone for the island and its games; three and @react-three/fiber for the Dream House editor; three-gpu-pathtracer pinned at 0.0.28 (its last WebGL version) for realistic photos; Blender 5 for models |
| Icons            | lucide-react-native                                                                                                                                                                                          |

## Run it on a new machine

Needs Node 22, Docker Desktop (running) and Git. On Windows, use Git Bash or WSL: the scripts use the `VAR=1 command` syntax.

1. `npm install`
2. `npx supabase start` (the first run downloads images), then `npx supabase db reset` to apply `supabase/migrations`.
3. Copy `.env.example` to `.env`. Fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from `npx supabase status`. `.env` is git-ignored: never commit it.
4. `npx expo start --web`, or `npx expo start` for phones (Expo Go or a development build).
5. Optional, for push notifications: `npm run functions` serves the Edge Functions (`supabase/functions`) with throwaway Web Push keys in the git-ignored `supabase/functions/.env`. The push integration tests skip themselves when it is not running.
6. Local sign-ups need the code from the confirmation email: open Mailpit at http://127.0.0.1:54324.
7. `node tests/e2e/seed.mjs` creates two paired accounts and prints their emails and passwords. Sign in as one in a normal window and as the other in a private window to test games and live sync.

## Deployment

`.github/workflows/deploy.yml` runs on every push to `claude/usverse-main`. It checks the app, applies the migrations to the hosted Supabase project, deploys the `notify` Edge Function (creating the Web Push keys once, as Supabase secrets `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`: never replace them, or every subscribed phone goes silent), then publishes the web app on GitHub Pages at `https://zakneet.github.io/USVERSE/`. Phones install it with "Add to Home Screen".

- The workflow needs two repository secrets, `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`, and the project ref in the `SUPABASE_PROJECT_REF` variable or in `supabase/project-ref`. Pages must be set to deploy from GitHub Actions.
- Email codes: with the repository secrets `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (optional `SMTP_PORT`, default 465, and `SMTP_FROM`), the workflow turns on email confirmation and password reset. Both send a 6-digit code typed in the app, never a link, because an iPhone opens links in Safari, outside the installed app. Without the secrets, accounts are confirmed at sign-up and "Forgot password?" is hidden: the app reads `mailer_autoconfirm` from `/auth/v1/settings`. The emails are built from `email.*` in the locale files by `node scripts/email-templates.mjs` (`supabase/templates`, checked by `npm test`) and use the account's `locale` metadata, which the app keeps in step with the profile.
- Sign-ups stay open (owner's choice). To stop them: set `USVERSE_SIGNUPS=closed` or commit `supabase/signups-closed`.
- Notifications on phones: on iPhone and iPad, web push only works after "Add to Home Screen" (iOS 16.4 or later). Then Me → Notifications → Turn on, and "Send me a test".
- `scripts/web-postbuild.mjs` adds the install manifest and icons, and the `404.html` fallback that GitHub Pages needs.
- To check a production build locally: `EXPO_BASE_URL=/USVERSE npx expo export --platform web`, then serve `dist` under `/USVERSE`.

## Checks before every commit

- `npm run typecheck`
- `npm test`: unit tests (Vitest). Files Vitest loads must not import `react-native` or `lucide-react-native`, so keep rules and models in plain TypeScript (like `src/features/games/logic.ts` and `src/features/house/model`).
- `npm run test:integration`: needs the local Supabase stack. Covers pairing, RLS, Dream House sync and games.
- `npm run test:e2e`: the right-to-left browser test (`tests/e2e/rtl.mjs`). Needs the local stack and `npx expo start --web` on port 8081; set `E2E_SHOTS=<folder>` to keep screenshots.
- `npx prettier --write <files you touched>`. Settings are in `.prettierrc`: single quotes, width 200, `objectWrap: collapse`.
- `npx expo lint` needs network access to expo.dev. The project has no ESLint config yet.

## Conventions

- **Stickers:** emoji in the interface are shown as cute 3D stickers rendered in Blender (`<Sticker emoji="…" />` in `src/design/components`, falling back to the emoji when none exists). To add or change one: edit `tools/blender/stickers.py` (a function plus its emoji in `STICKERS`), run `blender -b --factory-startup -P tools/blender/stickers.py -- <dir> [name …]`, then `python3 tools/stickers_post.py <dir>` (white border, writes `assets/stickers`), and regenerate `src/design/stickers.ts` from `<dir>/manifest.json`. Card texts and Emoji Detective clues stay real emoji.
- **Code layout:** routes live in `src/app`. Tabs are in `(app)`; full screens include `island`, `game/[id]`, `house/[id]` and `folder/[id]`. Feature code goes in `src/features/<feature>`, shared UI in `src/design/components`.
- **Database:**
  - Each feature has its own migration in `supabase/migrations`.
  - Clients can only select, and only their couple's rows. Every write is an RPC with rate limits and clear error codes (`not_paired`, `slow_down`, …).
  - Error codes are translated under `errors.*`.
- **Realtime:**
  - Private broadcast channels must be named `couple:<couple_id>:<scope>`. The `realtime.messages` policies check the second segment.
  - Postgres change events are filtered by RLS.
- **i18n:**
  - `src/i18n/locales/{en,fr,ar}.json` are the source of truth. Edit them directly, with the same key in all three files.
  - Plural forms: English one/other; French one/many/other; Arabic zero/one/two/few/many/other.
  - `src/i18n/locales.test.ts` fails on missing keys, plural forms or placeholders, on any `t('…')` key missing from the files, and on missing game cards.
  - Locale-aware dates, lengths and areas are in `src/i18n/format.ts`.
  - Right-to-left: use `start`/`end`, `marginStart`, `paddingEnd`, `borderTopStartRadius` and so on, never left/right; mirror arrows and Send icons with `mirror`. A line that really means a physical side says `rtl: physical`. On the web, start/end follow the `dir` on the root View in `app/_layout.tsx`. `src/i18n/rtl.test.ts` enforces this and also fails on hardcoded labels, titles and placeholders.
- **Affection envelopes (`src/features/couple/Delivery.tsx`):** gestures received while the app was closed arrive in one envelope. It waits for a tap; the tap sets `nudges.seen_at` for all of them, so it never comes back. A Supabase query is only sent once it is awaited or given a `then()`: never write `void supabase.from(…).update(…)` (`nudges.test.ts` checks).
- **French:** say « tu » to one person, « vous » only for the couple. A no-break space goes before ! ? : ; » and after « (`locales.test.ts` checks).
- **Fonts (`src/design/fonts.ts`):** only the current language's fonts load, and the web never waits for them.
- **Games (`src/features/games`):**
  - Answers are sealed moves. RLS hides them until both partners have answered the same round and slot (`game_slot_open`).
  - Each move bumps `game_sessions.rev`, and clients refetch when it changes.
  - Both phones derive the game state from the session seed and the visible moves, using the deterministic random generator in `model.ts`.
  - `turn.ts` says who each game waits for ("Your turn" on Home and Play). A new game, or a changed step, needs its rule there.
  - Cards live in the locale files as `games.c.<bank>.<n>` (append only). `BANKS` in `model.ts` holds the deck sizes and `TAGS` the moods of each card (f fun, d deep, r romantic, s spicy), so change them together.
  - Decks (`deck_v` 2): each couple has its own shuffle per game and mood; `start_game` sets `deck_start` from the rounds already played, so no card repeats until the deck is used up. Older sessions (`deck_v` 1) keep `LEGACY_BANKS`.
  - Spicy cards need `profiles.games_spicy` from both partners, checked in `start_game` (`spicy_off`). Couples write their own cards (`game_cards`, author edits, either deletes); `start_game` copies them into `session.extra`.
  - Sounds (`sound.ts`, `assets/sounds`, on/off per device) and heart bursts (`ui/cues.tsx`) follow what the partner does; hearts respect reduced motion.
- **Push notifications (`src/features/notifications`, `supabase/functions/notify`):**
  - After an action, the app calls `announce(kind, id)`. The function checks that the event exists, belongs to the caller's couple, is from the last 10 minutes and was not announced yet (`push_events`), then sends to the partner's devices.
  - Web Push is implemented with WebCrypto only (`supabase/functions/_shared/webpush.ts`, tested against the RFC 8291 vector); native builds go through Expo's push service and need `EAS_PROJECT_ID`. The service worker is `public/sw.js`.
  - The function uses plain `fetch`, no npm imports, and only sends to known push services.
  - A push never contains anything a partner wrote. With previews off (the default) it does not name the partner either. Recipients choose categories (`push_love`, `push_play`, `push_plans`).
  - Push texts live in the locale files under `push.*`; `npm run push-strings` copies them into the function, and `npm test` fails when they drift.
- **Dream House (`src/features/house`):**
  - Sync is an op-log with gapless revision numbers and field-level conflict handling (`sync/`).
  - Presence and live previews go over broadcast.
  - Also has versions, plus helper proposals that need the partner's approval.
  - Sculpted models: `tools/blender/models.py` builds them from code into `assets/models/*.glb`: `blender -b --factory-startup -P tools/blender/models.py -- assets/models [name …]`. Blender's glTF exporter needs numpy (`apt-get install blender python3-numpy`).
    - Each Blender material is named after a catalog slot, so the house's own materials paint the model. The app projects UVs in metres and fits the model to the item's size (`scene/models.ts`, `scene/fit.ts`); `margin` keeps sofa arms their size when a sofa is resized.
    - Catalog items opt in with `model`, `margin`, `pet` and `lightAt`. Their parts still draw the 2D plan and thumbnails, and show until the model loads.
    - `metro.config.js` adds `glb` to the asset extensions: restart Metro after changing it.
    - Pets (`scene/Pet.tsx`): the objects `body`, `head` and `tail` keep their joint as origin. The head follows the camera when it is near; a tap makes the pet wag and float hearts. Frames are only requested while it moves, and reduced motion is respected.
  - Realism: physical sky (`scene/sky.ts`), relief maps derived from the procedural textures (`patterns.ts`, including stacked stone and fluted wood), ambient occlusion on the web at high quality (`Effects.web.tsx`). Stairs come straight, floating (thick treads, no risers, glass side), L-shaped or spiral.
  - "Realistic photo" in Export (web): `PhotoRender.web.tsx` path-traces the current view for up to 50 seconds (at most `PHOTO_PIXELS`, so dense phone screens get more samples per pixel), picks an exposure from the image, removes speckles with a 3 × 3 median and smooths the grain it measures (`develop.ts`). The tracer gives later meshes the wrong material after one with several materials, so those are split while it runs; three r187 lacks a shader chunk the tracer includes, so it is stubbed.
- **3D screens:** the Dream House and the world are only imported through `src/features/stage/lazy.tsx` → `screens.ts`, so three.js stays out of the first download. Never write `import()` inside the 3D code: Metro would move three.js into `__common-*.js`. After an export, `WebGLRenderer` must only be found in `screens-*.js`.
- **Our world (`src/features/world`, route `island`):** plain three.js, no React inside the scene. The buttons (`ui/`) are React Native and read the store `world.hud`.
  - `engine/` draws (sky, one painted material with 25 surfaces, leaves, grass, fur, particles, post-processing) and picks its own quality on slow phones. `island/` is the map, the ground and walking; `people/`, `pet/`, `audio/`, `home/` (the Dream House, on foot).
  - A game is a `Mode` played on the island (race, duel, draw, stars, hunt, chkobba) or a `Room` of its own (kitchen, escape), started by `match.ts`. Its rules are plain and tested: the same actions give the same state on both phones. Alone, one plays with Mochi the cat, who never passes for the partner.
  - Live over the broadcast channel `couple:<id>:island`, and directly from phone to phone when the network allows it (WebRTC, STUN only). Nothing is stored. Check every number that comes from the other phone.
  - Private folders never appear on the island: it is a shared screen.
  - Everything one sees or hears is made by the scripts in `tools/art`, never downloaded. Models: `blender -b --factory-startup -P tools/art/areas.py -- <folder> [lo] [names]`, then `map.mjs` and `files.mjs` (→ `assets/world`). Sounds: `node --experimental-strip-types tools/art/sounds.mjs`. In `aMat`, a glow of 2/255 keeps snow away.
  - Special evenings (`special.ts`): New Year, Valentine's day, the couple's day and its own dates bring fireworks; the last hour of the year is counted down.
- **The island behind Home and Play:**
  - One world is shared by all pages (`world/keeper.ts`, `useWorld.ts`): its canvas moves from page to page, sleeps when nobody looks and ends after two minutes. The house editor calls `releaseWorld` first, so a phone never runs two 3D scenes.
  - `world/WorldBackdrop.web.tsx` shows it without walking (`levels/perch.ts`). `front/view.ts` holds the camera and where things lie in the picture (`ANCHORS`), so the papers and buttons laid over it stay in place on every screen; `front/places.ts` holds the camera of each game's place. After changing one, look at 320 × 568, 390 × 844 and 844 × 390.
  - Home never tells who is there: the live link only starts when one walks on the island.
  - The flight comes once a day, and never with reduced motion. Until the scene is ready, the last picture of the day (kept on the device, erased on signing out) or a drawn cover shows; whoever saves data keeps the picture.
  - Gestures wait in the mailbox (`boxed` in `Delivery.tsx`) and only open when touched.
  - Speed (30 December): on phones (tier 0 and 1) the shadows of everything that never moves are drawn once and kept (`engine/still.ts`, `sky.keep`); only people, pets, doors and the swing cast theirs in every picture. Whatever moves must be left out of `Still.adopt`, a change of shape needs `sky.still?.stale()`, and a material from elsewhere needs `inShadows` (`engine/gl.ts`). `engine/pace.ts` lowers grass and smoothing, then sharpness, by the average time of a picture (never 1/dt). Notes and effects are unpacked a little at a time, ahead of the music (`Sound.ahead`): nothing heavy may happen at the first touch.
  - Sharpness (`engine/sharp.ts`, setting in `src/lib/picture.ts`): phones draw 540 to 720 lines while moving, never less, enlarged by `LARGER` in `post.ts`; the canvas itself stays at full HD. At rest (`Level.restful`) they draw 1080 lines, or, when that is too slow, gather them from several shifted pictures (`GATHER`). "Full HD" is always 1080. Behind Home and Play (`Level.posed`, the swing) every pixel of the screen is drawn at 30 images a second, whatever the setting; 900 then 720 lines only if the phone cannot follow. `canvas.dataset.drawn` says what is drawn.
  - Downloaded world files stay in the Cache API (`engine/store.ts`). `tools/art/front.py` makes the numbers, the mailbox and the lampions.
- **Playing on a phone:** `src/lib/pad.ts` (the stick is under the right thumb unless changed), `src/lib/fullscreen.ts`, and `useLying` in `src/design/page.tsx`. Every game has a layout for a lying phone; the older ones use `Split` in `games/ui/frame.tsx`.
- **Levels:** `deck_v` 3 games start as easy, medium (kisses, flirting) or hard (intimate, both partners must allow spicy cards; `start_game` checks). `LEVEL_GAMES` in `model.ts`. Texts stay tasteful, between consenting adults, with a swap for whoever prefers another card.
- **Our pet (`src/features/pet`, table `pets`):** one per couple. It grows with days and care, and is never ill, sad or gone.

## Where things stand (29 December 2026)

Done and tested:

- **Accounts:** sign-up and sign-in, onboarding, and secure pairing with consent from both partners. Email confirmation and password reset by code (`tests/integration/email-auth.test.ts`, `(auth)/forgot`).
- **Home (new look, 29 December):** the first page is the living island: the two of us on the swing, our days in light bulbs, a mailbox that holds what my partner sent, today's mission on a paper hung from the branch. Touching my partner sends a kiss, a hug or a flower. Below the fold: greeting, "Your turn" games, all the gestures, Parallel Day, letters, mood weather check-ins, plans, Coming up, Our Story, island level. Play opens on the eight places of the 3D games, with the card games below. The tab bar is a plain pill with flat icons: the owner asked for it to stay simple.
- **Our world (29 December):** a realistic island for two, with gestures, hugs, seats, seasons, weather, day and night, a pet, places for our memories and the Dream House to walk through. Games: pizzeria, old tower (escape), sky race, duels, easel, star shower, treasure hunt, Chkobba in a café from Sidi Bou Saïd. Alone or together, in three languages, lying and upright. Checked with two scripted browsers; not yet on real phones, and the sounds only by numbers. The migrations `20261229…` were read closely but not run on a local stack (no Docker on that machine), nor was `tests/integration/our-pet.test.ts`.
- **Avatars (`src/features/profile`, route `avatar`):** the owner chose the look of the characters in `tools/art/people.py` on 30 December; another, more film-like style was refused and only lives on the local branch `film-people`. Do not restyle the heads, hair or clothes that exist: new pieces go at the end of the job list, so the others stay the same to the byte.
  - `AvatarSpec` (`design/components/avatar-spec.ts`) is saved as JSON in `profiles.avatar`. Everything newer than December 2026 is optional there and `normalizeAvatar` fills it in: `face` (ten measures from -1 to 1), `beard`, `iris`, `tone`, `dye`, `outfit`, and `made` (`photo`, `kept`, or null for "not asked yet"). An old avatar must keep looking the same.
  - From a photo: `photo/Selfie.web.tsx` (our own camera, with an oval, hints and a picture that takes itself) or a chosen photo → `photo/vision.ts` (MediaPipe face points and hair mask, on the phone) → `photo/measure.ts` (pure, tested: measures, skin, hair, beard, glasses) → `people/likeness.ts` moves the points of the drawn head. `AvatarMaker.tsx` lets everything be corrected by hand.
  - **The photo never leaves the phone and is never stored.** MediaPipe as published reports its usage to Google with no way to turn it off: `node tools/face.mjs <folder with the two models>` takes that code out while packing `assets/face`, and a test fails if an address is left. Never import `@mediapipe/tasks-vision` directly at run time (types only). About 8 MB, loaded only when somebody makes an avatar from a photo.
  - `AvatarQuestion.tsx` asks accounts whose `made` is null once, on Home after the flight.
- **Places:** a memory folder per place with photos, videos and notes stored on the device; folders can be renamed and carry a date and place. Also a love map and reminders to rewatch.
- **Dream House 3D studio:**
  - Building parts: walls, levels, openings, roofs, stairs, pools.
  - Views: 2D and 3D, and a walkthrough.
  - Furnishing: furniture, materials and lighting.
  - Collaboration: live sync, undo/redo, versions, helper proposals, comments (pinned to any part of the plan; either partner marks one done, only the author deletes).
  - Exports, and a path-traced "Realistic photo" on the web.
  - Realism (18 December): physical sky, relief textures, ambient occlusion. Blender models: modular and curved sofas, a leather lounge chair, an arc lamp, a bed (double and king), a dining chair, a bar stool, a sun lounger, palm, monstera, and a cat and a dog. Finishes: stacked stone, fluted oak and walnut, white render. Floating stairs. The villa template uses them.
- **18 games:** code, database, strings in three languages, unit and integration tests. Since 19 December: 1,270 cards, mood picker with consent-based spicy cards, "Our cards", history with a Doodle gallery, "your turn" push, sounds and hearts. All 18 were played on the web with two accounts, including Arabic at phone width. Not yet tried on a real phone (finger drawing in Doodle Duel especially).
- **Games from our story (19 December):** "Remember when…", "Our photo memory" and "Finish my sentence" (`games/story.ts`, `ui/story.tsx`, the "From our story" section of Play). When a game starts, `story_material` copies into `game_sessions.story` only what both partners already see: places, photos and songs outside private folders, past events (not birthdays) and lived dates, sentences of opened letters (never a sealed capsule or surprise). Rounds are capped by the material; too little gives `not_enough_photos`, `not_enough_letters` or `not_enough_story`. Tests: `tests/integration/story-games.test.ts`.
- **Letters (`src/features/letters`, routes `letters/*`):** quick notes, letters with the envelope delivery, and time capsules. A capsule opens at 9:00 on the chosen day in the writer's time zone. Its body is hidden by RLS (`letter_bodies`) until `opens_at`, so the lock holds on the server. The sender can take back their own messages.
- **Romance (19 December):**
  - Love check-in (`src/features/love`, route `love`): each week, one or two ways I feel loved and what I'd like to give. Kept private unless both choose to swap (RLS through `love_week_swapped`).
  - Our songs (`src/features/songs`, route `songs`): links only from known music apps (`song_link_ok`, same list as `model.ts`), one "our song", songs attached to a place.
  - Surprises: letters of kind `surprise` that open on a chosen day onto a collage of shared photos (never private folders) and "our numbers" (`ourNumbers` in `story/model.ts`).
  - Voice notes (`src/features/voice`, up to 3 minutes) in notes, letters and memory folders. A letter's voice file follows the letter's seal (`letter_voice_open` in the storage policy).
  - Tests: `tests/integration/romance.test.ts`.
- **Parallel Day (`src/features/parallel`, route `parallel`):** one mission a day for both (30 missions, text or photo, shuffled per couple so none repeats within a cycle). Each answers in their own day, today or yesterday by their profile time zone. Answers and photos stay sealed by RLS and storage policy until both answered. Replaced the old home "daily mission".
- **Date Lab (`src/features/datelab`, routes `dates/*`):** 52 date ideas, 16 of them for Tunisia where the owner comes from (`dates.idea.<n>`, append only: hearts and plans store the index) with vibe, budget and "we're apart" filters, and a surprise draw. A heart stays private until both heart the same idea (a match, RLS via `i_like_idea`). Planned dates have a day or "someday", place, budget in a chosen currency, and appear in "Coming up" on home.
- **Our Future (`src/features/future`, routes `future/*`):** shared board of dreams (Dreaming, Planning, Lived it) with category, target year and a checklist of steps.
- **Our Story (`src/features/story`, route `story`):** a timeline of everything shared (events, places, letters, capsules, Parallel Days, dates lived, dreams, houses, games per local day), 19 milestones without streaks (`story.m.<id>`, checked by `locales.test.ts`), and shared counters (`trackers`: films, sushi… with +/−, never below 0).
- **Push notifications:** Web Push for the installed web app and Expo push for native builds, sent by the `notify` Edge Function. Settings per device and per category, previews off by default, a test button. Tested end to end against a stand-in push service; a real browser subscription could not be tried in the cloud session (its network blocks Google's push registration host).
- **Settings:** profile, private notes, notifications, privacy (export, delete, unpair) and reminders.
- **Deployment:** live since 18 December 2026 at `https://zakneet.github.io/USVERSE/`, on the hosted Supabase project `oweahcexjkjinjpsdjju` (ref in `supabase/project-ref`). The workflow pins Supabase CLI 3.6.0: `db push` needs `--remote`, hosted changes need `--yes`.
- **Time zones and right-to-left:** `tests/integration/time-zones.test.ts` (phone and server agree on today in ±45-minute and ±14-hour zones; a couple 25 hours apart shares 23 hours of each Parallel Day; capsules open at 9:00 in the writer's zone) and `tests/e2e/rtl.mjs` (Arabic layout in the browser).

Next:

1. **First use on real phones:** Android in Chrome (menu → Install app), iPhone in Safari (Share → Add to Home Screen). Email codes need the owner to add the SMTP secrets. A native iPhone app needs Apple's paid developer account; a native Android APK could be built free with EAS later.
2. **More Dream House realism (owner's request, 18 December):** more Blender models (kitchen pieces, dining table, outdoor sofa, parasol), double-height rooms, wood ceiling beams, pergola. Try the photo render and the pets on a real phone.

Every new feature needs:

- a migration with RLS and RPCs;
- its tables added to `export_my_data`;
- an integration test for who can access what;
- strings in English, French and Arabic.
