// Today's weather from Open-Meteo (free, no key). Location comes from browser
// geolocation, or a city the user searched for. Cached for an hour.
import { settings } from './db.js';
import { isMock, mockWeather } from './mock.js';

const CACHE_MS = 60 * 60 * 1000;

const CODES = [
  [[0], 'Clear', '☀️'], [[1], 'Mostly clear', '🌤️'], [[2], 'Partly cloudy', '⛅'], [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'], [[51, 53, 55, 56, 57], 'Drizzle', '🌦️'], [[61, 63, 65, 66, 67], 'Rain', '🌧️'],
  [[71, 73, 75, 77], 'Snow', '🌨️'], [[80, 81, 82], 'Rain showers', '🌦️'], [[85, 86], 'Snow showers', '🌨️'],
  [[95, 96, 99], 'Thunderstorm', '⛈️'],
];
export function describe(code) {
  const hit = CODES.find(([c]) => c.includes(code));
  return hit ? { label: hit[1], icon: hit[2] } : { label: 'Weather', icon: '🌡️' };
}

export const getLocation = () => settings.get('location', null); // { lat, lon, name, source }
export const setLocation = (loc) => settings.set('location', loc);

export function locate(timeout = 8000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is not available in this browser.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), name: 'Your location', source: 'gps' }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was denied.' : 'Could not get your location.')),
      { timeout, maximumAge: 30 * 60 * 1000, enableHighAccuracy: false },
    );
  });
}

export async function searchCity(q) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('City search failed.');
  const j = await res.json();
  return (j.results || []).map((r) => ({
    lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3), source: 'city',
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
  }));
}

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local

// Returns a compact weather summary, or throws.
export async function getWeather({ force = false } = {}) {
  let loc = await getLocation();
  // GPS users get a fresh fix once per cache window; a searched city stays put.
  const cached = await settings.get('weather', null);
  const fresh = cached && cached.date === today() && Date.now() - cached.fetchedAt < CACHE_MS;
  if (!force && fresh && loc && cached.lat === loc.lat && cached.lon === loc.lon) return cached;

  if (!loc || loc.source === 'gps') {
    try { loc = await locate(); await setLocation(loc); } catch (e) { if (!loc) throw e; }
  }
  let w;
  try {
    w = await fetchForecast(loc);
  } catch (e) {
    if (isMock()) w = mockWeather();
    else if (cached && cached.date === today()) return { ...cached, stale: true };
    else throw e;
  }
  const out = { ...w, lat: loc.lat, lon: loc.lon, place: loc.name, date: today(), fetchedAt: Date.now() };
  await settings.set('weather', out);
  return out;
}

async function fetchForecast({ lat, lon }) {
  const p = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'auto', forecast_days: '1',
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,weather_code,wind_speed_10m_max,uv_index_max',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`);
  if (!res.ok) throw new Error('Weather service is not responding.');
  const j = await res.json();
  const d = j.daily, c = j.current, h = j.hourly;
  const part = (from, to) => {
    const idx = h.time.map((t, i) => [new Date(t).getHours(), i]).filter(([hr]) => hr >= from && hr < to).map(([, i]) => i);
    if (!idx.length) return null;
    const temps = idx.map((i) => h.temperature_2m[i]);
    return {
      temp: Math.round(temps.reduce((a, b) => a + b, 0) / temps.length),
      rain: Math.max(...idx.map((i) => h.precipitation_probability[i] ?? 0)),
    };
  };
  return {
    now: { temp: Math.round(c.temperature_2m), feels: Math.round(c.apparent_temperature), code: c.weather_code, wind: Math.round(c.wind_speed_10m) },
    day: {
      max: Math.round(d.temperature_2m_max[0]), min: Math.round(d.temperature_2m_min[0]),
      feelsMax: Math.round(d.apparent_temperature_max[0]), feelsMin: Math.round(d.apparent_temperature_min[0]),
      rainChance: d.precipitation_probability_max[0] ?? 0, rainMm: d.precipitation_sum[0] ?? 0,
      code: d.weather_code[0], wind: Math.round(d.wind_speed_10m_max[0]), uv: Math.round(d.uv_index_max[0] ?? 0),
    },
    parts: { morning: part(7, 12), afternoon: part(12, 18), evening: part(18, 23) },
  };
}

// One line summary of the weather.
export function weatherText(w) {
  if (!w) return 'Weather unknown.';
  const p = w.parts || {};
  const seg = (n, x) => (x ? `${n} ${x.temp}°C (rain ${x.rain}%)` : null);
  return [
    `Now ${w.now.temp}°C, feels like ${w.now.feels}°C, ${describe(w.now.code).label.toLowerCase()}, wind ${w.now.wind} km/h.`,
    `Today ${w.day.min} to ${w.day.max}°C (feels ${w.day.feelsMin} to ${w.day.feelsMax}°C), ${describe(w.day.code).label.toLowerCase()}, rain chance ${w.day.rainChance}% (${w.day.rainMm} mm), max wind ${w.day.wind} km/h, UV ${w.day.uv}.`,
    [seg('Morning', p.morning), seg('Afternoon', p.afternoon), seg('Evening', p.evening)].filter(Boolean).join(', ') + '.',
  ].join(' ');
}
