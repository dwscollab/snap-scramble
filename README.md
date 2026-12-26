# Snap Scramble (prototype)

A phone-first photo scavenger hunt for road trips, parties and nights out. A host sets up a hunt, players join with a code and a nickname, and every photo lands as an instant-film print on a map of where it was taken. The game ends with a favorites vote and a recap: winners, the host character's lines, the prints on a table and the trip map.

Built with SvelteKit 2 and Svelte 5, for Vercel, Supabase (free plan), Cloudflare R2, Google Maps Platform and Claude.

## What works in this prototype

- Host setup in about a minute: occasion (road trip, party or family day, night out), rating, category packs, prompt count, timer, judging choice, whether the host plays, and a host character. Every option has a default.
- Prompt lists built library-first (half easy, a third medium, the rest hard, two easy openers, no three of a kind in a row), with swap, remove and write-your-own (checked for phone numbers, emails and handles). With Claude on, "Fresh ideas from AI" mixes in new prompts that are re-checked before use.
- Starter library: car ride classics, hockey night, rest stops, around town, park and nature, holiday lights, party at home, city explorer, mild dares.
- Basic road trip mode: a destination (the arena) found with Google Places; arena prompts only count when the photo's GPS is within about 1.5 km of it; a "passenger or driver?" check before prompts show.
- Join by code (and QR in the lobby) with a nickname and a personal photo look (Natural, Warm, Faded, Black and white, Punchy).
- Camera: "Take photo" opens the phone camera; "Choose from photos" picks from the camera roll. GPS is read the moment the shutter button is pressed; camera-roll picks fall back to the photo's own saved location; with neither, the photo posts with "Location unknown" and no pin.
- Quick edits before posting: look, brightness, contrast, zoom and position. Photos are cropped square, about 1,600 px, saved as WebP (JPEG on browsers that can't make WebP), with all metadata stripped. The unfiltered original is kept for the recap.
- Judging: AI first with player votes when unsure (default), votes on every photo, or AI only. Anyone can challenge a passed photo. Nobody votes on their own photo; a tie goes to the player. A host who isn't playing makes the calls instead.
- Scoring: 10/20/30 by difficulty, +5 for the first to land a prompt, favorite votes worth 10 each (capped so they can't decide the game alone).
- Host characters by rating tier (family ranger and robot, teen announcer, 21+ bartender, 18+ late-night host) with at least three fallback lines per event, so the game never waits on AI.
- Live feed, map tab, scoreboard, timer with 10- and 1-minute warnings, favorites vote, recap page.
- Photo privacy: each game has its own AES-256 key; phones encrypt photos before upload and decrypt after download, so the bucket only holds unreadable files, and deleting a game deletes its key. Viewing links expire in minutes.
- After Dark (prototype only): open the site with `#AFTERDARK` at the end of the address to switch to the dark theme and show the 21+ and 18+ categories. The 18+ pack holds placeholder prompts only.
- Offline: the app shell is cached, and photos taken without signal wait on the phone and upload when signal returns.

### Local mode (no keys)

With no keys set, everything runs on one phone: games are saved in the browser, photos in IndexedDB (encrypted), the map is drawn without tiles, host lines come from the line bank, and a demo judge passes most photos and sends some to a vote. "Add 3 demo players" in the lobby adds simulated players who shoot drawn photos, vote and pick favorites, so one phone can try the whole game. In the static demo, where the frame blocks GPS, photos get a simulated position along a pretend drive so the map has pins.

### Not in this prototype (from the plan's later stages)

Group setup lobby, weekend-apart and solo explorer modes, lightning rounds, forfeit remix (Gemini), player approve/deny of prompts, the end-of-game gallery email (Resend), personal game history across devices, host unlock codes (replacing `#AFTERDARK`), teams (each player is their own team for now), prompts drip-fed by distance, and the shared prompt library filling up from AI and host prompts (the table exists; nothing writes to it yet).

## Road trip route prompts

On a road trip the host can add where the drive starts, up to 3 stops, and where it ends, then tap **Plan the drive**.

- **Planning (once, at setup):** the server asks Google Routes for the drive, Places Text Search *along that route* for landmarks a short detour away, and Geocoding for the towns you pass (about 1 Routes, 1 Places and 5 Geocoding calls per plan). `src/lib/server/maps.ts`, `src/routes/api/geo/route`.
- **Picking places:** up to 6 towns and landmarks, spread along the drive, skipping the first and last 8% and anything more than 6 km off the road (`pickSpots` in `src/lib/game/route.ts`). The host can skip any of them.
- **Prompts:** about a third of the list goes to those places, one per place. Claude writes them when AI is on; otherwise built-in wording is used ("A sign that says Gilroy", "A thumbs up in front of ..."). Drive-by prompts are passengers only; the one that needs everyone in the shot says "at a stop". Drivers still see no prompts at all.
- **Unlocking:** route prompts start locked under **Coming up on the drive**. Passengers' and the host's phones watch location (low accuracy, only while something is locked) and open a prompt when someone gets within about 5 miles, or has passed it on the road. The server re-checks the distance. The host can **Open now** by hand (GPS off, a detour). Photos for a locked prompt are refused.
- **Counting:** a route photo must be taken within 4 km of a town or 1.5 km of a landmark.
- **Map:** the planned road and its places are drawn under the photo pins.
- **Demo:** a pretend drive with made-up places marked "(demo town)" and "(demo landmark)". The pretend car moves along it over the timer (or an hour); the host gets **Drive ahead 10 minutes (demo)** to see prompts open.
- **Not yet:** re-routing mid-trip, and a live "you are here" dot on the map.

## Camera and film looks

- **Square camera:** "Take photo" opens a live camera inside the app (Safari on iPhone, Chrome on Android). The square window is exactly the crop that gets printed. If the browser won't open the camera (no permission, older browser, or inside an embedded preview), the phone's own camera app opens instead and the player lines up the square right after. Camera roll picks get the same line-up step (drag, pinch, arrow keys, or sliders).
- **Live-view resolution:** photos from the in-app camera are a video frame, usually 1080 to 1920 px on the short side, which is plenty for the 1600 px square print.
- **Film looks** (`src/lib/photo/process.ts`), graded in pixel math with split toning, grain and vignette, and previewed live in the viewfinder: Natural, Golden Hour 200, Evergreen 400, Vivid Slide, Soft Portrait, Instant Color, Vintage Instant B&W, Hard Contrast B&W. Names are original and describe the feel, not any film brand. Each has a description that screen readers announce. Old ids (warm, faded, bw, punchy) map to the nearest new look.

## Accessibility

Built to WCAG 2.2 AA and checked with axe-core in headless Chromium at iPhone size (390 px) on every screen, at 200% text, and in the After Dark theme.

- Text follows the phone's text size: iOS Larger Text (through `-apple-system-body`), Android font scale and browser zoom (all sizes in rem). Layouts wrap instead of clipping at 200%.
- Contrast: every theme's text, placeholder, disabled and border colors are tested in `src/tests/contrast.test.ts` (4.5:1 for text, 3:1 for borders). Disabled buttons stay readable instead of fading out.
- Pictures never sit on top of text. Decorative prints are hidden from screen readers; real photos get alt text with the prompt, the player and the place.
- The handwriting face is only used for short player names at 20 px or more; prompts and captions use the regular typeface.
- Tap targets are at least 44 by 44 px; focus rings are two-tone so they show on light and dark; dialogs move focus in and close with Escape; page titles change per screen; motion stops with Reduce Motion.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173, local mode
npm test             # rules, a full game on the local backend, and screen smoke tests
npm run check        # type check
npm run build        # Vercel build
npm run build:demo   # static demo in build-demo/ (hash routing, everything mocked)
```

To try it on your phone during development: `npm run dev -- --host`, then open the "Network" address on a phone on the same Wi-Fi. Camera and GPS need HTTPS on phones, so for real testing use a Vercel preview deploy.

## Set it up for real

Do these once. Keys go only in Vercel's settings (and a local `.env` that is never committed). `.env.example` lists every setting.

### 1. GitHub and Vercel

1. Create an empty GitHub repository, push this code to it.
2. In Vercel: Add New > Project > import the repository. Framework preset: SvelteKit. Every push now deploys, with a preview link for every branch.
3. In Vercel > Project > Settings > Environment Variables, add the settings below as you set each service up, then redeploy.
4. Add `CRON_SECRET` (any long random string). `vercel.json` schedules a daily call to `/api/keepalive`, which keeps the free Supabase project awake and deletes games older than a year.

### 2. Supabase (data, sign-in, live updates)

1. Create a project on the free plan.
2. SQL editor > New query > paste `supabase/schema.sql` > Run. This creates the tables, row-level security, the private key table, the table grants and the realtime publication. It's safe to run again after an update.
   Project Settings > Data API: keep `public` in the exposed schemas. The `private` schema stays unexposed; the server reaches photo keys through two server-only functions.
3. Authentication > Sign In / Providers: turn on **Anonymous sign-ins** (guests) and keep **Email** on.
4. Authentication > URL Configuration: set the **Site URL** to your Vercel address (for example `https://snap-scramble.vercel.app`) and add `https://snap-scramble.vercel.app/**` under **Redirect URLs** (add a preview pattern too if you test previews, like `https://*-yourteam.vercel.app/**`).
5. Sign-in email: Supabase's default Magic Link email works as is. Its link goes to `/auth/callback`, which signs the host in and returns them to the page they started from. Open it in the same browser you asked from (the link carries a one-time check stored in that browser). If the Redirect URLs entry is missing, the link lands on the home page and still signs you in, but doesn't return you to setup.
   Hosts stay signed in on their phone (the session refreshes itself) and can host any number of games. After 30 days from their last sign-in the app signs them out and asks again (`tuning.signInDays`; done in the app because Supabase's session time limit is a paid-plan setting).
   Optional, once you have custom SMTP (Supabase only lets you edit templates then): add the code to the Magic Link template, for example `Your Snap Scramble code: {{ .Token }}`. Typing the code works inside a home-screen app, which keeps its own cookies apart from Safari.
6. Project Settings > API Keys: copy the URL and the **publishable** key (`sb_publishable_...`, or the legacy anon key) into `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY`, and the **secret** key (`sb_secret_...`, or the legacy service role key) into `SUPABASE_SERVICE_ROLE_KEY` (server only). Both kinds of key work with the Supabase libraries this app uses; the secret key is only ever used on the server.
7. Before the road trip: test that a quiet week doesn't pause the project (the daily cron should keep it awake), and know where **Resume project** is in the dashboard in case it does.

### 3. Cloudflare R2 (photos, optional at first)

Until the four R2 settings are filled in, photos go to a private Supabase Storage bucket named `snap-photos` in the same project. The app creates it on the first upload; you don't need to do anything. Photos are encrypted on the phone with the game's key either way, and links expire in minutes. Supabase's free plan holds 1 GB, roughly 3,000 photos at about 300 KB each (each post stores the print and the original). Switch to R2 (10 GB free, no download fees) before you share the game widely. New games then use R2; photos already in Supabase stay there and won't show once R2 is on, so switch between games.

1. R2 > Create bucket, for example `snap-scramble-photos`. Keep it private (no public access, no custom domain).
2. Bucket > Settings > CORS policy, so phones can upload and download directly:

```json
[
	{
		"AllowedOrigins": ["https://snap-scramble.vercel.app"],
		"AllowedMethods": ["GET", "PUT"],
		"AllowedHeaders": ["content-type"],
		"MaxAgeSeconds": 3600
	}
]
```

3. R2 > Manage API tokens > Create token with Object Read & Write on that bucket only. Copy the account ID, access key ID and secret into `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, plus `R2_BUCKET`, in Vercel > Settings > Environment Variables, then redeploy.

### Analytics (optional)

The app sends cookieless page views to Vercel Web Analytics once it's turned on: Vercel > the project > Analytics > Enable, then redeploy. Game ids, join codes, query strings and #hash flags are removed from every address first. Four events (game created, player joined, photo posted, game finished) carry only the occasion and rating tier; Vercel shows custom events on its Pro plan only, while page views work on the free plan. Analytics is off in local mode and the demo.

### 4. Google Maps Platform

1. In Google Cloud, create a project with billing, and enable Maps JavaScript API, Geocoding API, Places API (New) and Routes API.
2. Create a **browser key** restricted to your Vercel domains (HTTP referrers) and to the Maps JavaScript API: `PUBLIC_GOOGLE_MAPS_KEY`. Optionally create a Map ID for styled maps: `PUBLIC_GOOGLE_MAP_ID`.
3. Create a **server key** restricted to Geocoding API, Places API (New) and Routes API: `GOOGLE_MAPS_SERVER_KEY`, and set `PUBLIC_GEO_MODE=server`.
4. Set budget alerts. Family-scale use stays inside the free monthly allowances.
5. What each lookup costs (Google's prices, Dec 2026). Solo explorer's place search asks for each place's summary and traits (what it serves, live music, sports on TV, price), which puts it in the Nearby Search Enterprise + Atmosphere tier: 1,000 free a month, then $40 per 1,000. Picking the bar for a night out, or finding Pride spots, adds one Place Details call per place (Enterprise + Atmosphere: 1,000 free a month, then $25 per 1,000). Destination and route searches stay in the cheaper Pro tier (5,000 free a month).

### 4b. Nearby events (optional)

Create a free key at developer.ticketmaster.com (5,000 calls a day) and add it as `TICKETMASTER_API_KEY`. When it's set, each AI prompt draft looks up concerts, games and shows near the game for the next few hours, and up to two prompts can play off them. Weekend games skip it, since friends are in different cities.

### 5. Claude

1. Create an API key in the Claude Console and add it as `ANTHROPIC_API_KEY`. For local development you can instead run `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`.
2. Set `PUBLIC_AI_MODE=server`. Turn this on together with Supabase, so only signed-in players can spend AI calls.
3. Models: Claude Haiku 5.5 judges photos (a 512 px copy, low effort) and writes host lines; Claude Sonnet 5.6 is set up for heavier drafting. Override with `CLAUDE_LIGHT_MODEL` and `CLAUDE_HEAVY_MODEL`. A refusal, timeout or error never blocks the game: the photo goes to a vote and lines come from the line bank.

## Phones

- **iPhone (Safari)** and **Android (Chrome)** both work in the browser, with no app store.
- Add to Home Screen: iPhone: Share > Add to Home Screen. Android: menu > Install app. It then opens full screen with its own icon.
- Camera: "Take photo" uses the system camera through the browser (works the same in Safari, Chrome and the home-screen app). The first time, the phone asks for camera access.
- Location: the first shot asks for location access. If someone says no, their photos post with "Location unknown". To change it later: iPhone Settings > Privacy & Security > Location Services > Safari Websites (or the home-screen app); Android Chrome > Settings > Site settings > Location.
- iOS Safari strips the location from photos it hands to web pages, which is why the app reads GPS at the moment of the shot instead.
- Known gaps: older iPhones (before iOS 16.4) may not support the offline photo queue in the home-screen app; iOS can clear a home-screen app's stored data if it's unused for weeks (that only affects local mode); some Android camera apps return photos without location, which then use GPS from the shot.

## Code map

```
src/lib/game/        rules.ts (judging, votes, scoring), promptlist.ts, narrator.ts, config.ts (tuning knobs), types.ts
src/lib/content/     prompts.ts (packs and starter library), characters.ts (host cast and line banks)
src/lib/photo/       process.ts (crop, looks, encode), location.ts (GPS, EXIF), crypto.ts (per-game key), queue.ts (offline uploads)
src/lib/services/    env.ts (which adapters are on), backend.ts (contract), mock-backend.ts, supabase-backend.ts, ai.ts, geo.ts
src/lib/server/      Supabase admin, R2, Google, Claude: server only, never sent to phones
src/routes/          /, /host/new, /join/[code], /game/[id], /game/[id]/recap, /api/*
supabase/schema.sql  tables, row-level security, realtime
```

Rules shared by the local backend and the server live in `src/lib/game`, so both play the same game. Tuning numbers (points, bonuses, caps, timers) are in `src/lib/game/config.ts`.

## Security notes

- Secrets are only read in `src/lib/server` and `hooks.server.ts`; nothing secret is bundled for phones.
- Every write goes through a server route that checks the caller with Supabase Auth (`getUser()`), then applies the rules. Phones can only read games they belong to (row-level security).
- `#AFTERDARK` is a prototype convenience: anyone who reads the page code can find it. Before strangers use the app, replace it with per-host unlock codes checked on the server, as the plan describes.
- The Supabase path (auth, realtime, photo upload) is written to the services' documented APIs but has only been exercised through local mode and type checks; test it on a Vercel preview before the trip.
