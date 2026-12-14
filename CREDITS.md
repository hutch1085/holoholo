# Credits and licenses

The MIT license in [LICENSE](LICENSE) covers Holoholo's own code: `src/`, `worker/`, `public/index.html`, the built `public/game.js` and the build files. It also covers the app icons in `public/art/app/`, which are drawn in code for this project.

Everything else in `public/` keeps the license of where it came from:

## The real Hawaiʻi (map data, `public/data/`)

- **Terrain:** AWS Terrain Tiles (Mapzen Terrarium; USGS 3DEP/NED, NOAA and GEBCO bathymetry). Coasts, harbors and reefs from NOAA NCEI CUDEM topobathy (public domain).
- **Satellite imagery** (`img*`): Sentinel-2 cloudless 2025, s2maps.eu by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2025). **CC BY-NC-SA 4.0: non-commercial use only.**
- **Painted map** (`pimg*`, Settings › Ground): © ESA WorldCover project 2021 / contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium, CC BY 4.0. Elevation from AWS Terrain Tiles.
- **Reefs at 22 snorkel spots; the layouts of the Lanaʻi Cat Sanctuary and of UH Manoa's ballfield, football field and amphitheatre:** USDA Farm Service Agency, National Agriculture Imagery Program (NAIP) aerial photography 2021–22 (public domain).
- **Roads, buildings, land use, coastline, places and storefront names:** Overture Maps Foundation (release 2026-11-18), including © OpenStreetMap contributors. The road, building and place files are derived from this data and are available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- **Building heights and tower shapes:** measured from airborne lidar, USGS 3D Elevation Program and NOAA (public domain): the 2023 surveys of Oʻahu, Maui Nui and east Hawaiʻi Island (`HI_NOAAMauiOahu_1/2/3_B20`) and the Hawaiʻi Island survey of 2018–19 (`HI_Hawaii_Island_2017`), read from the USGS Entwine point tiles. Kauaʻi and Niʻihau keep the map data's own heights.

## Art (`public/art/`)

- Building facades, roofs, tree sprites, ground textures, character portraits, chapter posters and the title poster were generated with AI image models — Z-Image Turbo (Tongyi-MAI, Apache 2.0), SD-Turbo (Stability AI Community License) and SSD-1B (Segmind, Apache 2.0) with LCM-LoRA (OpenRAIL++) — then cut, tiled and color-matched for the game.
- **Vehicles:** the helicopter body is carved into 3D from a blueprint sheet drawn with Google Gemini, and the motorcycle's bodywork is traced from Gemini's side and top drawings. The boat, rotors, wheels and skids are modeled in code.
- **People:** the rider, mission characters, crowds, paddlers and jet-ski riders, and the figures of the Kamehameha and Duke Kahanamoku statues, are CC0 models by Quaternius (Animated Men & Women and Ultimate Modular Men & Women packs), posed, recolored and given hats, canes and regalia for this game.

## Sound and music (`public/audio/`)

- **Soundtrack clips** (`audio/*.mp3`): generated with MusicGen-small (Meta AI; model weights CC BY-NC 4.0). **Non-commercial use only.** The "Live synth band" option is synthesized in code.
- **Sound effects:** CC0 field recordings from Freesound.org by AlexanderChe (motorcycle), qubodup (helicopter, jet, whoosh, mynas), kyles (outboard), Noted451 (surf), teadrinker (wind), soundrecorder7 (rain), lennyboy (thunder), petenice (splash), squareal and qubodup (crash), leonelmail (thud), Snipperbes (prop plane), AmishRob (horn), pooky1 (shutter) and BenjaminNelan (rooster), cut into loops for the game. The humpback song is a public-domain NOAA recording. The interface chimes are synthesized in code.
- **Live radio:** the website plays five Honolulu stations straight from each station's own stream, ads and all. None of their audio is in this repository, and Holoholo isn't affiliated with them: [HI93](https://hi93oahu.com/) and [102.7 Da Bomb](https://1027dabomb.net/) (Pacific Media Group), [975 KHCM](https://www.975khcm.com/) (Malama Media Group), [Island 98.5](https://island985.iheart.com/) (iHeartMedia), [Power 104.3](https://www.power1043.com/) (SummitMedia).

## Fonts and libraries

- **Fonts:** Lilita One and M PLUS Rounded 1c (SIL Open Font License), loaded from Google Fonts. They're not included here.
- **Libraries:** [three.js](https://threejs.org) (MIT) and [fflate](https://github.com/101arrowz/fflate) (MIT), bundled into `game.js` with [esbuild](https://esbuild.github.io) (MIT).

## Story and places

*Tutu's Lei* was written for this game. The eight lei are the official island emblems: ʻilima (Oʻahu), kukui (Molokaʻi), kaunaʻoa (Lanaʻi), lokelani (Maui), hinahina (Kahoʻolawe), lehua (Hawaiʻi), mokihana (Kauaʻi) and pupu (Niʻihau). The palaces, churches, memorials, lighthouses and telescopes are hand-built models placed on their real building footprints. Waterfalls are traced down the real cliffs in the elevation data. Kilauea's summit lake and fountaining follow the eruption pattern of 2024–25; the East Rift fissure in "Pele's Fury" is fiction.
