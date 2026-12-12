# Holoholo — Hawaiʻi Island Hopper

Ride, sail and fly around the real Hawaiian Islands, free in your browser. No accounts, no ads.

**Play it:** https://holoholo.paani.workers.dev

![Holoholo](public/thumb.png)

- **All eight main islands**, built from real elevation data, satellite imagery, coastlines, roads and buildings
- **Tutu's Lei**, a story in 12 chapters that takes you from the Punahou Carnival to every island, one lei flower at a time
- **59 side jobs**: deliveries, races, rescues, firefighting, photo tours, whale and dolphin spotting
- **A motorcycle, a speedboat and a helicopter**, plus rides and upgrades to buy in the Garage
- **43 Golden Honu** to find, **66 landmarks**, live Honolulu radio, day and night, island weather
- **A world that is lived in**: traffic, people on the sidewalks, boats and helicopters, whales in season, spinner dolphins, honu, and birds (ʻiwa, white terns, mynahs, shearwaters, tropicbirds), all sculpted in code
- **Four ways to play**, picked on the start screen: Story or Free roam on your own (nobody else sees you), a Co-op party (invite only, up to 4), or Ride with others (everyone online nearby). One save for all four. No chat
- **Phones, keyboards and gamepads**. It installs as a Home Screen app

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer.

```sh
npm install
npm run build      # bundles src/ into public/game.js
npm run dev        # http://localhost:8787, with multiplayer
```

Or just serve the `public/` folder, which already has a built `game.js` (single player only):

```sh
python3 -m http.server 8080 --directory public
```

## Put it online

The game runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/) on the free plan:

```sh
npx wrangler login
npm run deploy
```

`public/` is served as static files. `worker/worker.js` adds the site's address to the front page's link preview, runs the multiplayer relay (one Durable Object) and keeps daily visitor counts (a second one: no cookies or IDs, each browser counted once a day by a code deleted at midnight; the totals page is at `/stats/<STATS_KEY>` once you set a private `STATS_KEY` in your own copy of `wrangler.jsonc`). See `wrangler.jsonc`.

## How it's put together

| Where | What |
| --- | --- |
| `src/main.js` | Start-up: loading, the title screen, the game loop |
| `src/game.js` | The game: vehicles, saving, interactions, the day |
| `src/world/` | Terrain, imagery, water, roads, buildings, trees, sky and the hand-built places |
| `src/vehicles/` | The motorcycle, boat and helicopter, traffic, planes, people and sea life |
| `src/npc.js`, `src/ambient.js`, `src/birds.js` | Traffic, people and sea life; boats, ships and aircraft; birds |
| `src/missions.js` | The story and the jobs (their text and routes are in `public/data/missions.json`) |
| `src/ui.js` | The HUD, minimap, big map, menus, Garage and Settings |
| `src/coach.js` | The welcome card and the step-by-step lessons |
| `src/app.js` | Home Screen app support and the save backup code |
| `src/mp/` | The multiplayer client and the nickname filter |
| `worker/` | The website's server: link previews, the multiplayer relay and visitor counts |
| `public/` | The website as it's deployed: page, built game, art, audio and map data |

## Saving

The game saves itself in the browser on each device, every 30 seconds, after every job and when you leave. **Settings › Your game › Back up** gives you a code that holds the whole game; **Restore** loads it on another phone, computer or browser. **Start over** begins a new game.

## Credits and licenses

The **code** is MIT licensed (see [LICENSE](LICENSE)).

The **art, audio and map data** in `public/` keep their own licenses, listed in [CREDITS.md](CREDITS.md). Some only allow non-commercial use: the satellite imagery (CC BY-NC-SA 4.0) and the soundtrack (CC BY-NC 4.0). The map data comes from OpenStreetMap through Overture Maps (ODbL). So Holoholo itself stays free and non-commercial, and anyone reusing those files has to keep to their terms.

Mahalo for playing. Drive safe on the real roads, and always respect ʻaina, kai and kupuna.
