'use strict';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker not registered:', err));
}

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const el = {
  banner: $('status-banner'),
  main: $('weather'),
  locate: $('locate-btn'),
  form: $('search-form'),
  input: $('city-input'),
  note: $('search-note'),
  results: $('search-results'),
  favWrap: $('favorites-wrap'),
  favs: $('favorites'),
  save: $('save-btn'),
  retry: $('retry-btn'),
  errorDetail: $('error-detail'),
  city: $('city-name'),
  temp: $('current-temp'),
  wind: $('wind-speed'),
  humidity: $('humidity'),
  condition: $('condition'),
  nowIcon: $('now-icon'),
  forecast: $('forecast'),
};

/* ---------- Safe storage ---------- */
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
  },
};

/* ---------- WMO weather codes -> label + icon ---------- */
const svg = (inner) =>
  `<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
const CLOUD = (dy = 0) =>
  `<path transform="translate(0 ${dy})" d="M18 44a9 9 0 0 1 1.5-17.9A13 13 0 0 1 45 29a7.5 7.5 0 0 1 1 15Z" fill="var(--cloud)"/>`;
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]
  .map((a) => `<line x1="32" y1="9" x2="32" y2="14" stroke="var(--sun)" stroke-width="4" transform="rotate(${a} 32 32)"/>`)
  .join('');

const ICONS = {
  clear: svg(`<circle cx="32" cy="32" r="11" fill="var(--sun)"/>${RAYS}`),
  partly: svg(`<circle cx="24" cy="24" r="9" fill="var(--sun)"/>${CLOUD(4)}`),
  cloud: svg(CLOUD(2)),
  fog: svg(`${CLOUD(-6)}<g stroke="var(--cloud)" stroke-width="4"><line x1="14" y1="48" x2="50" y2="48"/><line x1="20" y1="56" x2="46" y2="56"/></g>`),
  rain: svg(`${CLOUD(-6)}<g stroke="var(--rain)" stroke-width="4"><line x1="24" y1="46" x2="21" y2="54"/><line x1="34" y1="46" x2="31" y2="54"/><line x1="44" y1="46" x2="41" y2="54"/></g>`),
  snow: svg(`${CLOUD(-6)}<g fill="var(--ink-soft)" stroke="none"><circle cx="23" cy="50" r="2.5"/><circle cx="33" cy="54" r="2.5"/><circle cx="43" cy="50" r="2.5"/></g>`),
  storm: svg(`${CLOUD(-6)}<polygon points="34,40 26,52 32,52 29,60 41,46 34,46" fill="var(--sun)" stroke="none"/>`),
};

function describe(code) {
  if (code === 0) return ['Clear', 'clear'];
  if (code === 1) return ['Mostly clear', 'clear'];
  if (code === 2) return ['Partly cloudy', 'partly'];
  if (code === 3) return ['Overcast', 'cloud'];
  if (code === 45 || code === 48) return ['Fog', 'fog'];
  if (code >= 51 && code <= 57) return ['Drizzle', 'rain'];
  if (code >= 61 && code <= 67) return ['Rain', 'rain'];
  if (code >= 71 && code <= 77) return ['Snow', 'snow'];
  if (code >= 80 && code <= 82) return ['Rain showers', 'rain'];
  if (code === 85 || code === 86) return ['Snow showers', 'snow'];
  if (code >= 95) return ['Thunderstorm', 'storm'];
  return ['Unknown', 'cloud'];
}

/* ---------- UI state machine: idle | loading | ready | error ---------- */
function setState(next, detail = '') {
  el.main.dataset.state = next;
  el.main.setAttribute('aria-busy', String(next === 'loading'));
  if (next === 'error') el.errorDetail.textContent = detail;
}

function setBanner(text, tone = 'neutral') {
  el.banner.textContent = text;
  el.banner.dataset.tone = tone;
}

/* ---------- Helpers ---------- */
const round2 = (n) => Number(n).toFixed(2);
const fmtTime = (ms) => {
  const d = new Date(ms);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
};
const dayName = (iso, i) =>
  i === 0 ? 'Today' : new Date(`${iso}T12:00:00`).toLocaleDateString([], { weekday: 'short' });

/* ---------- Weather loading ---------- */
let currentPlace = null;
let requestId = 0;

function forecastUrl(lat, lon) {
  return (
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${round2(lat)}&longitude=${round2(lon)}` +
    '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto'
  );
}

async function loadWeather(place) {
  const id = ++requestId;
  currentPlace = place;
  store.set('last_place', place);
  setState('loading');
  setBanner(`Fetching forecast for ${place.label}…`);

  try {
    const res = await fetch(forecastUrl(place.lat, place.lon));
    if (!res.ok) throw new Error(`Weather service returned ${res.status}`);
    const data = await res.json();
    if (id !== requestId) return; // a newer request replaced this one

    renderForecast(data, place);
    setState('ready');

    const cachedAt = res.headers.get('X-Cached-At');
    if (cachedAt) {
      setBanner(`Offline mode: showing cached forecast from ${fmtTime(Number(cachedAt))}`, 'offline');
    } else {
      setBanner(`Updated just now • ${place.label}`, 'online');
    }
  } catch (err) {
    if (id !== requestId) return;
    console.warn(err);
    const offline = !navigator.onLine;
    setState(
      'error',
      offline
        ? 'You are offline and this place has not been loaded before. Connect to the internet, or open a saved city.'
        : 'The weather service did not respond. Check your connection and try again.'
    );
    setBanner(offline ? 'Offline: no saved forecast for this place.' : 'Forecast unavailable.', 'offline');
  }
}

function renderForecast(data, place) {
  const [label, icon] = describe(data.current.weather_code);
  el.city.textContent = place.label;
  el.temp.textContent = Math.round(data.current.temperature_2m);
  el.wind.textContent = `${data.current.wind_speed_10m} km/h`;
  el.humidity.textContent = `${data.current.relative_humidity_2m}%`;
  el.condition.textContent = label;
  el.nowIcon.innerHTML = ICONS[icon];

  const { time, weather_code, temperature_2m_max: max, temperature_2m_min: min } = data.daily;
  const weekLo = Math.min(...min);
  const weekHi = Math.max(...max);
  const span = Math.max(weekHi - weekLo, 1);

  el.forecast.replaceChildren(
    ...time.map((iso, i) => {
      const [dayLabel, dayIcon] = describe(weather_code[i]);
      const left = ((min[i] - weekLo) / span) * 100;
      const width = ((max[i] - min[i]) / span) * 100;
      const li = document.createElement('li');
      li.innerHTML =
        `<span class="day">${dayName(iso, i)}</span>` +
        `<span title="${dayLabel}" role="img" aria-label="${dayLabel}">${ICONS[dayIcon]}</span>` +
        `<span class="lo">${Math.round(min[i])}°</span>` +
        `<span class="track" aria-hidden="true"><span style="left:${left}%;width:${Math.max(width, 4)}%"></span></span>` +
        `<span class="hi">${Math.round(max[i])}°</span>`;
      return li;
    })
  );
  updateSaveButton();
}

/* ---------- Geolocation ---------- */
el.locate.addEventListener('click', () => {
  if (!navigator.geolocation) {
    setBanner('Geolocation is not supported by this browser. Search by city instead.', 'offline');
    return;
  }
  setBanner('Finding your location…');
  navigator.geolocation.getCurrentPosition(
    (pos) => loadWeather({ label: 'My location', lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => setBanner('Location permission denied. Search by city instead.', 'offline'),
    { timeout: 10000, maximumAge: 600000 }
  );
});

/* ---------- City search (debounced) ---------- */
let debounceTimer;
let lastResults = [];

function debounce(fn, ms) {
  return (...args) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => fn(...args), ms);
  };
}

function showNote(text) {
  el.note.textContent = text;
  el.note.hidden = !text;
}

async function searchCities() {
  const q = el.input.value.trim();
  showNote('');
  if (q.length < 2) {
    lastResults = [];
    el.results.hidden = true;
    return;
  }
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`
    );
    if (!res.ok) throw new Error('Search unavailable');
    const data = await res.json();
    if (el.input.value.trim() !== q) return; // input changed while waiting
    lastResults = data.results || [];
    renderResults();
    if (!lastResults.length) showNote(`No places found for “${q}”.`);
  } catch {
    lastResults = [];
    el.results.hidden = true;
    showNote('Search needs a connection. Open a saved city to see its last forecast.');
  }
}

function renderResults() {
  el.results.replaceChildren(
    ...lastResults.map((r) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = r.name;
      const small = document.createElement('small');
      small.textContent = [r.admin1, r.country].filter(Boolean).join(', ');
      btn.append(' ', small);
      btn.addEventListener('click', () => choose(r));
      li.append(btn);
      return li;
    })
  );
  el.results.hidden = !lastResults.length;
}

function choose(r) {
  const label = [r.name, r.admin1].filter(Boolean).join(', ');
  el.input.value = '';
  el.results.hidden = true;
  lastResults = [];
  showNote('');
  loadWeather({ label, lat: r.latitude, lon: r.longitude });
}

el.input.addEventListener('input', debounce(searchCities, 350));
el.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearTimeout(debounceTimer);
  await searchCities();
  if (lastResults.length) choose(lastResults[0]);
});

/* ---------- Saved cities ---------- */
const getFavs = () => store.get('favorites', []);
const samePlace = (a, b) => round2(a.lat) === round2(b.lat) && round2(a.lon) === round2(b.lon);

function renderFavs() {
  const favs = getFavs();
  el.favWrap.hidden = !favs.length;
  el.favs.replaceChildren(
    ...favs.map((f, i) => {
      const li = document.createElement('li');
      li.className = 'chip';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = f.label;
      open.addEventListener('click', () => loadWeather(f));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'remove';
      del.textContent = '×';
      del.setAttribute('aria-label', `Remove ${f.label} from saved cities`);
      del.addEventListener('click', () => {
        store.set('favorites', getFavs().filter((_, j) => j !== i));
        renderFavs();
        updateSaveButton();
      });
      li.append(open, del);
      return li;
    })
  );
}

function updateSaveButton() {
  const saved = currentPlace && getFavs().some((f) => samePlace(f, currentPlace));
  el.save.textContent = saved ? 'Saved' : 'Save city';
  el.save.setAttribute('aria-pressed', String(Boolean(saved)));
}

el.save.addEventListener('click', () => {
  if (!currentPlace) return;
  const favs = getFavs();
  const exists = favs.some((f) => samePlace(f, currentPlace));
  store.set('favorites', exists ? favs.filter((f) => !samePlace(f, currentPlace)) : [...favs, currentPlace]);
  renderFavs();
  updateSaveButton();
});

el.retry.addEventListener('click', () => currentPlace && loadWeather(currentPlace));

/* ---------- Connectivity ---------- */
window.addEventListener('online', () => {
  setBanner('Back online. Refreshing…', 'online');
  if (currentPlace) loadWeather(currentPlace);
});
window.addEventListener('offline', () => {
  setBanner('You are offline. Saved forecasts are still available.', 'offline');
});

/* ---------- Start ---------- */
renderFavs();
const last = store.get('last_place', null);
if (last) {
  loadWeather(last);
} else {
  setState('idle');
}
