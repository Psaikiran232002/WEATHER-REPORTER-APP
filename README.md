# WEATHER-REPORTER-APP
# Offline Weather

A weather app built with plain HTML, CSS and JavaScript that keeps working without an internet connection. It uses the free [Open-Meteo](https://open-meteo.com/) API, so there are no API keys and no frameworks.

**Live demo:** _add your link here after deploying_

![Screenshot of the app](screenshots/app.png)

## Features

- Current temperature, humidity, wind speed and a 7-day forecast
- "Use my location" button (browser geolocation)
- City search with debounced suggestions (Open-Meteo Geocoding API)
- Save favourite cities and reopen them with one tap
- Works offline: the app shell and every forecast you have loaded are cached on the device
- Status banner that says whether you are online or offline and when cached data was saved
- Four clear UI states: idle, loading (skeleton cards), ready and error
- Weather icons and labels mapped from WMO weather codes
- Responsive layout with automatic light and dark themes
- Installable as a home-screen app (PWA manifest)

## Tech stack

- HTML5, CSS3, vanilla JavaScript (ES2020)
- Service Worker and Cache Storage API
- Open-Meteo Forecast and Geocoding APIs
- `localStorage` for saved cities and the last viewed place

## Project structure

```
offline-weather-app/
├── index.html      # Page structure, status banner, search and forecast containers
├── styles.css      # Colour tokens, responsive layout, skeleton loaders
├── app.js          # Geolocation, search, fetching, UI state machine
├── sw.js           # Service Worker (offline caching)
├── manifest.json   # PWA manifest
└── icon.svg        # App icon
```

## How offline mode works

| Request | Strategy | Cache |
| --- | --- | --- |
| `index.html`, `styles.css`, `app.js`, manifest, icon | Cache-first | `weather-shell-v1` |
| `api.open-meteo.com` and `geocoding-api.open-meteo.com` | Network-first, cache fallback | `weather-data-v1` |

1. On install, the service worker pre-caches the app shell.
2. Each successful API response is saved with an `X-Cached-At` header.
3. When the network fails, the cached response is returned and the banner shows when it was saved.
4. If there is no network and nothing cached for that place, the app shows an error state instead of breaking.

## Run locally

Service workers only run on `https://` or `http://localhost`, so opening `index.html` directly from disk will not work. From the project folder:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Test offline mode

1. Open the app and load a city while online.
2. In Chrome or Edge, open DevTools, go to **Application → Service Workers** and confirm it is activated.
3. Tick **Offline** and reload the page.
4. The page and the last forecast should still load, with an "Offline mode" banner and no console errors.

## Deploy

- **GitHub Pages:** push the files to a repository, then go to **Settings → Pages** and deploy from the `main` branch, root folder.
- **Netlify Drop:** drag the project folder onto <https://app.netlify.com/drop>.

When you change any file, rename `weather-shell-v1` to `weather-shell-v2` in `sw.js` so returning visitors receive the update.

## Known limits

- A city can only be opened offline if its forecast was loaded at least once while online.
- City search needs a connection. Saved cities do not.
- Cached forecasts get older over time; the banner shows when they were saved.

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (free for non-commercial use).
## LIVE LINK 
https://monumental-druid-81ffdb.netlify.app/
