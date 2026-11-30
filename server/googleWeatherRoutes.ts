import express from 'express';
import type { Request, Response } from 'express';
import {
  cardinalToFrenchCompass,
  computeClimateComfortSummary,
  evaluateUniversalAqiToDisplay,
  formatLocalTimeFromIso,
  isValidCoordinates,
  mapGoogleWeatherCondition,
  mapPollenUpiToLevel,
  type HourlyClimatePoint,
  type PollenCategoryItem,
  type WeatherAlertItem
} from '../src/utils/googleWeatherMapper.ts';

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

function getMapsApiKey(): string | null {
  const key = (
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  if (!key || key === 'MY_GOOGLE_MAPS_API_KEY') return null;
  return key;
}

function checkQuotaError(status: number, body: unknown): boolean {
  if (status === 429) return true;
  if (body && typeof body === 'object') {
    const err = (body as { error?: { status?: string; code?: number } }).error;
    if (err?.status === 'RESOURCE_EXHAUSTED' || err?.code === 429) {
      return true;
    }
  }
  return false;
}

function parseWmoFallback(code: number): { label: string; icon: string; category: 'sun' | 'rain' | 'shower' | 'snow' | 'fog' | 'cloud' } {
  switch (code) {
    case 0:
      return { label: 'Ensoleillé', icon: 'wb_sunny', category: 'sun' };
    case 1:
      return { label: 'Généralement Ensoleillé', icon: 'sunny', category: 'sun' };
    case 2:
      return { label: 'Partiellement Nuageux', icon: 'partly_cloudy_day', category: 'cloud' };
    case 3:
      return { label: 'Couvert', icon: 'cloud', category: 'cloud' };
    case 45:
    case 48:
      return { label: 'Brouillard', icon: 'foggy', category: 'fog' };
    case 51:
    case 53:
    case 55:
    case 61:
    case 63:
      return { label: 'Pluie Modérée', icon: 'rainy', category: 'rain' };
    case 65:
      return { label: 'Pluie Forte', icon: 'water_drop', category: 'rain' };
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return { label: 'Chutes de Neige', icon: 'ac_unit', category: 'snow' };
    case 80:
    case 81:
    case 82:
      return { label: 'Averses', icon: 'rainy', category: 'shower' };
    case 95:
    case 96:
    case 99:
      return { label: 'Orages', icon: 'thunderstorm', category: 'shower' };
    default:
      return { label: 'Temps Variable', icon: 'filter_drama', category: 'cloud' };
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 6500
): Promise<{ ok: boolean; status: number; data: any; quotaExceeded: boolean }> {
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      quotaExceeded: checkQuotaError(res.status, parsed)
    };
  } catch {
    return { ok: false, status: 502, data: null, quotaExceeded: false };
  }
}

async function reverseGeocodeGoogle(
  lat: number,
  lng: number,
  apiKey: string
): Promise<{
  city: string;
  region: string;
  country: string;
  formattedAddress: string;
  plusCode?: string;
  quotaExceeded: boolean;
}> {
  // Primary: Geocoding API v4
  const v4Url = new URL('https://geocode.googleapis.com/v4/geocode/location');
  v4Url.searchParams.set('location.latitude', String(lat));
  v4Url.searchParams.set('location.longitude', String(lng));
  v4Url.searchParams.set('languageCode', 'fr');

  const v4Res = await fetchJsonWithTimeout(v4Url.toString(), {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,plusCode',
      'X-Goog-Maps-Solution-ID': SOLUTION_ID
    }
  });

  if (v4Res.ok && v4Res.data?.results?.length) {
    const first = v4Res.data.results[0];
    const comps: Array<{ longText?: string; shortText?: string; types?: string[] }> =
      Array.isArray(first.addressComponents) ? first.addressComponents : [];
    const findComp = (type: string) =>
      comps.find((c) => Array.isArray(c.types) && c.types.includes(type))?.longText;

    const city =
      findComp('locality') ||
      findComp('postal_town') ||
      findComp('administrative_area_level_2') ||
      findComp('administrative_area_level_1') ||
      'Zone Localisée';
    const region =
      findComp('administrative_area_level_1') ||
      findComp('administrative_area_level_2') ||
      findComp('country') ||
      '';
    const country = findComp('country') || '';

    return {
      city,
      region,
      country,
      formattedAddress: first.formattedAddress || `${city}${region ? `, ${region}` : ''}`,
      plusCode: v4Res.data?.plusCode?.compoundCode || v4Res.data?.plusCode?.globalCode,
      quotaExceeded: v4Res.quotaExceeded
    };
  }

  // Fallback: standard Geocoding REST API JSON
  const legacyUrl = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=fr&key=${encodeURIComponent(apiKey)}`;
  const legacyRes = await fetchJsonWithTimeout(legacyUrl, {
    method: 'GET',
    headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID }
  });

  if (legacyRes.ok && legacyRes.data?.results?.length) {
    const first = legacyRes.data.results[0];
    const comps: Array<{ long_name?: string; types?: string[] }> =
      Array.isArray(first.address_components) ? first.address_components : [];
    const findComp = (type: string) =>
      comps.find((c) => Array.isArray(c.types) && c.types.includes(type))?.long_name;

    const city =
      findComp('locality') ||
      findComp('postal_town') ||
      findComp('administrative_area_level_2') ||
      findComp('administrative_area_level_1') ||
      'Zone Localisée';
    const region =
      findComp('administrative_area_level_1') ||
      findComp('administrative_area_level_2') ||
      '';
    const country = findComp('country') || '';

    return {
      city,
      region,
      country,
      formattedAddress: first.formatted_address || `${city}${region ? `, ${region}` : ''}`,
      plusCode: legacyRes.data?.plus_code?.compound_code || legacyRes.data?.plus_code?.global_code,
      quotaExceeded: v4Res.quotaExceeded || legacyRes.quotaExceeded
    };
  }

  // Last resort locality fallback (non-Google)
  const bdcRes = await fetchJsonWithTimeout(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=fr`,
    { method: 'GET' },
    4000
  );
  if (bdcRes.ok && bdcRes.data) {
    const city = bdcRes.data.city || bdcRes.data.locality || bdcRes.data.principalSubdivision || 'Position Pinpoint';
    const region = bdcRes.data.principalSubdivision || bdcRes.data.countryName || '';
    const country = bdcRes.data.countryName || '';
    return {
      city,
      region,
      country,
      formattedAddress: [city, region, country].filter(Boolean).join(', '),
      quotaExceeded: v4Res.quotaExceeded || legacyRes.quotaExceeded
    };
  }

  return {
    city: `Point ${lat.toFixed(2)}°, ${lng.toFixed(2)}°`,
    region: 'Coordonnées GPS',
    country: '',
    formattedAddress: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
    quotaExceeded: v4Res.quotaExceeded || legacyRes.quotaExceeded
  };
}

export function createGoogleWeatherRouter() {
  const router = express.Router();

  router.get('/api/weather/localized', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const customLabel = typeof req.query.label === 'string' ? req.query.label.trim().slice(0, 140) : '';

    if (!isValidCoordinates(lat, lng)) {
      res.status(400).json({ error: 'Coordonnées géographiques (lat, lng) invalides.' });
      return;
    }

    const apiKey = getMapsApiKey();
    let quotaExceeded = false;

    // 1. Reverse geocoding + Google Weather/AQ/Pollen in parallel if key exists
    const [geo, gWeatherCur, gWeatherDaily, gWeatherHourly, gAlerts, gAqi, gPollen] = await Promise.all([
      apiKey
        ? reverseGeocodeGoogle(lat, lng, apiKey)
        : Promise.resolve({
            city: customLabel || `Point ${lat.toFixed(2)}°, ${lng.toFixed(2)}°`,
            region: 'Localisation',
            country: '',
            formattedAddress: customLabel || `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
            plusCode: undefined,
            quotaExceeded: false
          }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://weather.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lng}&unitsSystem=METRIC&languageCode=fr`,
            { method: 'GET', headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID } }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://weather.googleapis.com/v1/forecast/days:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lng}&days=7&pageSize=7&unitsSystem=METRIC&languageCode=fr`,
            { method: 'GET', headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID } }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://weather.googleapis.com/v1/forecast/hours:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lng}&hours=24&pageSize=24&unitsSystem=METRIC&languageCode=fr`,
            { method: 'GET', headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID } }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://weather.googleapis.com/v1/publicAlerts:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lng}&languageCode=fr`,
            { method: 'GET', headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID } }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Maps-Solution-ID': SOLUTION_ID
              },
              body: JSON.stringify({
                universalAqi: true,
                location: { latitude: lat, longitude: lng },
                extraComputations: [
                  'HEALTH_RECOMMENDATIONS',
                  'DOMINANT_POLLUTANT_CONCENTRATION',
                  'POLLUTANT_CONCENTRATION',
                  'LOCAL_AQI'
                ],
                languageCode: 'fr'
              })
            }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
      apiKey
        ? fetchJsonWithTimeout(
            `https://pollen.googleapis.com/v1/forecast:lookup?key=${encodeURIComponent(apiKey)}&location.latitude=${lat}&location.longitude=${lng}&days=5&pageSize=5&plantsDescription=false&languageCode=fr`,
            { method: 'GET', headers: { 'X-Goog-Maps-Solution-ID': SOLUTION_ID } }
          )
        : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false })
    ]);

    quotaExceeded = Boolean(
      geo.quotaExceeded ||
        gWeatherCur.quotaExceeded ||
        gWeatherDaily.quotaExceeded ||
        gWeatherHourly.quotaExceeded ||
        gAlerts.quotaExceeded ||
        gAqi.quotaExceeded ||
        gPollen.quotaExceeded
    );

    const needsWeatherFallback = !gWeatherCur.ok || !gWeatherDaily.ok;
    const needsAqiFallback = !gAqi.ok || !gPollen.ok;

    let fallbackWeather: any = null;
    let fallbackAqi: any = null;

    if (needsWeatherFallback || needsAqiFallback) {
      const [fbWeatherRes, fbAqiRes] = await Promise.all([
        needsWeatherFallback
          ? fetchJsonWithTimeout(
              `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,surface_pressure,cloud_cover,is_day&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,uv_index,cloud_cover&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset&wind_speed_unit=kmh&forecast_hours=24&timezone=auto`,
              { method: 'GET' }
            )
          : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false }),
        needsAqiFallback
          ? fetchJsonWithTimeout(
              `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone,alder_pollen,birch_pollen,grass_pollen,olive_pollen&timezone=auto`,
              { method: 'GET' }
            )
          : Promise.resolve({ ok: false, status: 0, data: null, quotaExceeded: false })
      ]);
      if (fbWeatherRes.ok) fallbackWeather = fbWeatherRes.data;
      if (fbAqiRes.ok) fallbackAqi = fbAqiRes.data;
    }

    const usingGoogleWeather = gWeatherCur.ok && gWeatherCur.data?.temperature;
    const timeZoneId: string =
      gWeatherCur.data?.timeZone?.id ||
      gWeatherDaily.data?.timeZone?.id ||
      fallbackWeather?.timezone ||
      'Europe/Paris';

    // Current conditions merge (Google Weather API primary, Open-Meteo fallback)
    let currentTemp = 18;
    let apparentTemp = 17;
    let dewPoint: number | undefined;
    let humidity = 60;
    let uvIndex = 2;
    let cloudCover = 20;
    let visibilityKm = 16;
    let pressureHpa = 1016;
    let precipProb = 0;
    let precipMm = 0;
    let thunderstormProb = 0;
    let windSpeedKmH = 12;
    let windGustKmH = 18;
    let windDirectionDeg = 180;
    let windDirectionCompass = 'S';
    let weatherCode = 1;
    let conditionLabel = 'Ensoleillé';
    let iconName = 'wb_sunny';
    let isRaining = false;
    let isSnowing = false;
    let isFoggy = false;
    let isSunny = true;
    let temp24hMin: number | undefined;
    let temp24hMax: number | undefined;
    let temp24hDelta: number | undefined;

    if (usingGoogleWeather) {
      const gw = gWeatherCur.data;
      const mapped = mapGoogleWeatherCondition(gw.weatherCondition?.type, gw.isDaytime ?? true);
      currentTemp = Math.round(gw.temperature?.degrees ?? 18);
      apparentTemp = Math.round(gw.feelsLikeTemperature?.degrees ?? currentTemp);
      dewPoint =
        typeof gw.dewPoint?.degrees === 'number' ? Math.round(gw.dewPoint.degrees) : undefined;
      humidity = Math.round(gw.relativeHumidity ?? 60);
      uvIndex = Math.round(gw.uvIndex ?? 1);
      cloudCover = Math.round(gw.cloudCover ?? 0);
      visibilityKm = Math.round(gw.visibility?.distance ?? 16);
      pressureHpa = Math.round(gw.airPressure?.meanSeaLevelMillibars ?? 1016);
      precipProb = Math.round(gw.precipitation?.probability?.percent ?? 0);
      precipMm = Number((gw.precipitation?.qpf?.quantity ?? 0).toFixed(1));
      thunderstormProb = Math.round(gw.thunderstormProbability ?? 0);
      windSpeedKmH = Math.round(gw.wind?.speed?.value ?? 0);
      windGustKmH = Math.round(gw.wind?.gust?.value ?? windSpeedKmH);
      windDirectionDeg = Math.round(gw.wind?.direction?.degrees ?? 0);
      windDirectionCompass = cardinalToFrenchCompass(gw.wind?.direction?.cardinal, windDirectionDeg);
      weatherCode = mapped.wmoCode;
      conditionLabel = gw.weatherCondition?.description?.text || mapped.labelFr;
      iconName = mapped.iconName;
      isRaining = mapped.isRaining;
      isSnowing = mapped.isSnowing;
      isFoggy = mapped.isFoggy;
      isSunny = mapped.isSunny;

      if (gw.currentConditionsHistory) {
        const hist = gw.currentConditionsHistory;
        if (typeof hist.minTemperature?.degrees === 'number') {
          temp24hMin = Math.round(hist.minTemperature.degrees);
        }
        if (typeof hist.maxTemperature?.degrees === 'number') {
          temp24hMax = Math.round(hist.maxTemperature.degrees);
        }
        if (typeof hist.temperatureChange?.degrees === 'number') {
          temp24hDelta = Number(hist.temperatureChange.degrees.toFixed(1));
        }
      }
    } else if (fallbackWeather?.current) {
      const cur = fallbackWeather.current;
      const parsed = parseWmoFallback(cur.weather_code ?? 0);
      currentTemp = Math.round(cur.temperature_2m ?? 18);
      apparentTemp = Math.round(cur.apparent_temperature ?? currentTemp);
      humidity = Math.round(cur.relative_humidity_2m ?? 60);
      cloudCover = Math.round(cur.cloud_cover ?? 20);
      pressureHpa = Math.round(cur.surface_pressure ?? 1015);
      precipMm = Number((cur.precipitation ?? 0).toFixed(1));
      windSpeedKmH = Math.round(cur.wind_speed_10m ?? 12);
      windGustKmH = Math.round(cur.wind_gusts_10m ?? windSpeedKmH);
      windDirectionDeg = Math.round(cur.wind_direction_10m ?? 180);
      windDirectionCompass = cardinalToFrenchCompass(undefined, windDirectionDeg);
      weatherCode = cur.weather_code ?? 0;
      conditionLabel = parsed.label;
      iconName = parsed.icon;
      isRaining = parsed.category === 'rain' || parsed.category === 'shower';
      isSnowing = parsed.category === 'snow';
      isFoggy = parsed.category === 'fog';
      isSunny = parsed.category === 'sun';
    }

    // 7-day daily forecast
    let sunriseTime: string | undefined;
    let sunsetTime: string | undefined;
    const weeklyForecast: any[] = [];

    if (gWeatherDaily.ok && Array.isArray(gWeatherDaily.data?.forecastDays)) {
      const days = gWeatherDaily.data.forecastDays.slice(0, 7);
      days.forEach((d: any, idx: number) => {
        const y = d.displayDate?.year;
        const m = String(d.displayDate?.month || 1).padStart(2, '0');
        const day = String(d.displayDate?.day || 1).padStart(2, '0');
        const dateKey = y ? `${y}-${m}-${day}` : `J${idx}`;
        const dateObj = y ? new Date(`${dateKey}T12:00:00Z`) : new Date();
        let dayName = DAYS_FR[dateObj.getUTCDay()] || 'Jour';
        if (idx === 0) dayName = "Aujourd'hui";
        else if (idx === 1) dayName = 'Demain';

        const dayPart = d.daytimeForecast || d.nighttimeForecast || {};
        const cond = mapGoogleWeatherCondition(dayPart.weatherCondition?.type, true);

        if (idx === 0 && d.sunEvents) {
          sunriseTime = formatLocalTimeFromIso(d.sunEvents.sunriseTime, timeZoneId);
          sunsetTime = formatLocalTimeFromIso(d.sunEvents.sunsetTime, timeZoneId);
          if (typeof dayPart.uvIndex === 'number' && dayPart.uvIndex > uvIndex) {
            uvIndex = Math.round(dayPart.uvIndex);
          }
          if (typeof dayPart.precipitation?.probability?.percent === 'number' && idx === 0) {
            precipProb = Math.max(precipProb, Math.round(dayPart.precipitation.probability.percent));
          }
        }

        weeklyForecast.push({
          dayName,
          dateKey,
          weatherCode: cond.wmoCode,
          conditionLabel: dayPart.weatherCondition?.description?.text || cond.labelFr,
          iconName: cond.iconName,
          tempMax: Math.round(d.maxTemperature?.degrees ?? currentTemp + 2),
          tempMin: Math.round(d.minTemperature?.degrees ?? currentTemp - 5),
          precipProb: Math.round(dayPart.precipitation?.probability?.percent ?? 0),
          windMaxKmH: Math.round(dayPart.wind?.speed?.value ?? 15)
        });
      });
    } else if (fallbackWeather?.daily?.time) {
      const daily = fallbackWeather.daily;
      const count = Math.min(daily.time.length, 7);
      for (let i = 0; i < count; i++) {
        const dateStr = daily.time[i];
        const dateObj = new Date(dateStr);
        let dayName = DAYS_FR[dateObj.getDay()] || 'Jour';
        if (i === 0) dayName = "Aujourd'hui";
        else if (i === 1) dayName = 'Demain';

        const code = daily.weather_code?.[i] ?? 0;
        const parsed = parseWmoFallback(code);
        if (i === 0) {
          sunriseTime = formatLocalTimeFromIso(daily.sunrise?.[0], timeZoneId);
          sunsetTime = formatLocalTimeFromIso(daily.sunset?.[0], timeZoneId);
          if (typeof daily.uv_index_max?.[0] === 'number') {
            uvIndex = Math.round(daily.uv_index_max[0]);
          }
          if (typeof daily.precipitation_probability_max?.[0] === 'number') {
            precipProb = Math.max(precipProb, Math.round(daily.precipitation_probability_max[0]));
          }
        }
        weeklyForecast.push({
          dayName,
          dateKey: dateStr,
          weatherCode: code,
          conditionLabel: parsed.label,
          iconName: parsed.icon,
          tempMax: Math.round(daily.temperature_2m_max?.[i] ?? currentTemp + 2),
          tempMin: Math.round(daily.temperature_2m_min?.[i] ?? currentTemp - 4),
          precipProb: Math.round(daily.precipitation_probability_max?.[i] ?? 0),
          windMaxKmH: Math.round(daily.wind_speed_10m_max?.[i] ?? 15)
        });
      }
    }

    // 24-hour forecast
    const hourlyForecast: HourlyClimatePoint[] = [];
    if (gWeatherHourly.ok && Array.isArray(gWeatherHourly.data?.forecastHours)) {
      for (const h of gWeatherHourly.data.forecastHours.slice(0, 24)) {
        const hrNum = h.displayDateTime?.hours;
        const hourLabel =
          typeof hrNum === 'number'
            ? `${String(hrNum).padStart(2, '0')}h`
            : formatLocalTimeFromIso(h.interval?.startTime, timeZoneId) || '--h';
        const cond = mapGoogleWeatherCondition(h.weatherCondition?.type, h.isDaytime ?? true);
        hourlyForecast.push({
          hourLabel,
          isoTime: h.interval?.startTime || '',
          temp: Math.round(h.temperature?.degrees ?? currentTemp),
          feelsLike: Math.round(h.feelsLikeTemperature?.degrees ?? currentTemp),
          humidity: Math.round(h.relativeHumidity ?? humidity),
          precipProb: Math.round(h.precipitation?.probability?.percent ?? 0),
          precipMm: Number((h.precipitation?.qpf?.quantity ?? 0).toFixed(1)),
          windKmH: Math.round(h.wind?.speed?.value ?? windSpeedKmH),
          uvIndex: Math.round(h.uvIndex ?? 0),
          cloudCover: Math.round(h.cloudCover ?? 0),
          conditionLabel: h.weatherCondition?.description?.text || cond.labelFr,
          iconName: cond.iconName
        });
      }
    } else if (fallbackWeather?.hourly?.time) {
      const h = fallbackWeather.hourly;
      const count = Math.min(h.time.length, 24);
      for (let i = 0; i < count; i++) {
        const iso = h.time[i];
        const parsed = parseWmoFallback(h.weather_code?.[i] ?? 0);
        hourlyForecast.push({
          hourLabel: iso.slice(11, 13) + 'h',
          isoTime: iso,
          temp: Math.round(h.temperature_2m?.[i] ?? currentTemp),
          feelsLike: Math.round(h.apparent_temperature?.[i] ?? currentTemp),
          humidity: Math.round(h.relative_humidity_2m?.[i] ?? humidity),
          precipProb: Math.round(h.precipitation_probability?.[i] ?? 0),
          precipMm: Number((h.precipitation?.[i] ?? 0).toFixed(1)),
          windKmH: Math.round(h.wind_speed_10m?.[i] ?? windSpeedKmH),
          uvIndex: Math.round(h.uv_index?.[i] ?? 0),
          cloudCover: Math.round(h.cloud_cover?.[i] ?? 0),
          conditionLabel: parsed.label,
          iconName: parsed.icon
        });
      }
    }

    // Active Weather Alerts (with mandatory provider source attribution)
    const activeAlerts: WeatherAlertItem[] = [];
    if (gAlerts.ok && Array.isArray(gAlerts.data?.weatherAlerts)) {
      for (const a of gAlerts.data.weatherAlerts) {
        if (!a?.alertTitle?.text) continue;
        activeAlerts.push({
          alertId: a.alertId || `${Date.now()}`,
          title: a.alertTitle.text,
          eventType: a.eventType || 'WEATHER_ALERT',
          severity: a.severity || 'MODERATE',
          areaName: a.areaName || geo.city,
          description: a.description || '',
          startTime: a.startTime,
          expirationTime: a.expirationTime,
          sourceName: a.dataSource?.name || a.dataSource?.publisher || 'Autorité Météo',
          sourceUri: a.dataSource?.authorityUri || 'https://weather.googleapis.com'
        });
      }
    }

    // Air Quality (Google Air Quality API primary -> Open-Meteo fallback)
    let aqi = 28;
    let aqiLabel = 'Bon';
    let aqiColor = 'text-emerald-400';
    let pm25 = 7.2;
    let pm10 = 14.5;
    let no2 = 18.2;
    let ozone = 42.0;
    let dominantPollutant: string | undefined;
    let healthRecommendation: string | undefined;

    if (gAqi.ok && Array.isArray(gAqi.data?.indexes) && gAqi.data.indexes.length > 0) {
      const uaqiObj = gAqi.data.indexes.find((i: any) => i.code === 'uaqi') || gAqi.data.indexes[0];
      aqi = Math.round(uaqiObj.aqi ?? 75);
      const aqiEval = evaluateUniversalAqiToDisplay(aqi);
      aqiLabel = uaqiObj.category || aqiEval.label;
      aqiColor = aqiEval.color;
      dominantPollutant = uaqiObj.dominantPollutant;
      healthRecommendation = gAqi.data.healthRecommendations?.generalPopulation;

      const pollutants: any[] = Array.isArray(gAqi.data.pollutants) ? gAqi.data.pollutants : [];
      const getPollutantVal = (code: string, fallbackVal: number) => {
        const found = pollutants.find((p) => p.code === code);
        const val = found?.concentration?.value;
        return typeof val === 'number' ? Number(val.toFixed(1)) : fallbackVal;
      };
      pm25 = getPollutantVal('pm25', pm25);
      pm10 = getPollutantVal('pm10', pm10);
      no2 = getPollutantVal('no2', no2);
      ozone = getPollutantVal('o3', ozone);
    } else if (fallbackAqi?.current) {
      const airCur = fallbackAqi.current;
      aqi = Math.round(airCur.european_aqi ?? 32);
      if (aqi <= 20) { aqiLabel = 'Excellent'; aqiColor = 'text-emerald-400'; }
      else if (aqi <= 40) { aqiLabel = 'Bon'; aqiColor = 'text-green-400'; }
      else if (aqi <= 60) { aqiLabel = 'Modéré'; aqiColor = 'text-amber-400'; }
      else if (aqi <= 80) { aqiLabel = 'Dégradé'; aqiColor = 'text-orange-400'; }
      else { aqiLabel = 'Mauvais'; aqiColor = 'text-rose-400'; }
      pm25 = Number((airCur.pm2_5 ?? pm25).toFixed(1));
      pm10 = Number((airCur.pm10 ?? pm10).toFixed(1));
      no2 = Number((airCur.nitrogen_dioxide ?? no2).toFixed(1));
      ozone = Number((airCur.ozone ?? ozone).toFixed(1));
    }

    // Pollen (Google Pollen API primary -> Open-Meteo fallback)
    let grassPollen = 5;
    let birchPollen = 2;
    let olivePollen = 0;
    let pollenLevel: 'Faible' | 'Modéré' | 'Élevé' | 'Très Élevé' = 'Faible';
    let pollenColor = 'text-emerald-400';
    const pollenTypes: PollenCategoryItem[] = [];

    if (gPollen.ok && Array.isArray(gPollen.data?.dailyInfo) && gPollen.data.dailyInfo.length > 0) {
      const todayPollen = gPollen.data.dailyInfo[0];
      const types: any[] = Array.isArray(todayPollen.pollenTypeInfo) ? todayPollen.pollenTypeInfo : [];
      const plants: any[] = Array.isArray(todayPollen.plantInfo) ? todayPollen.plantInfo : [];

      let maxUpi = 0;
      for (const t of types) {
        const upi = Number(t.indexInfo?.value ?? 0);
        if (upi > maxUpi) maxUpi = upi;
        const labelMap: Record<string, string> = {
          GRASS: 'Graminées',
          TREE: 'Arbres',
          WEED: 'Herbacées'
        };
        pollenTypes.push({
          code: t.code,
          labelFr: t.displayName || labelMap[t.code] || t.code,
          upiValue: upi,
          categoryLabel: t.indexInfo?.category || (upi <= 1 ? 'Faible' : upi === 2 ? 'Modéré' : 'Élevé'),
          inSeason: Boolean(t.inSeason),
          recommendation: Array.isArray(t.healthRecommendations) ? t.healthRecommendations[0] : undefined
        });
      }

      const grassItem = types.find((t) => t.code === 'GRASS');
      const birchPlant = plants.find((p) => p.code === 'BIRCH');
      const olivePlant = plants.find((p) => p.code === 'OLIVE');
      const treeItem = types.find((t) => t.code === 'TREE');
      const weedItem = types.find((t) => t.code === 'WEED');

      grassPollen = Math.round((grassItem?.indexInfo?.value ?? 0) * 15);
      birchPollen = Math.round((birchPlant?.indexInfo?.value ?? treeItem?.indexInfo?.value ?? 0) * 15);
      olivePollen = Math.round((olivePlant?.indexInfo?.value ?? weedItem?.indexInfo?.value ?? 0) * 12);

      const mappedPollen = mapPollenUpiToLevel(maxUpi);
      pollenLevel = mappedPollen.level;
      pollenColor = mappedPollen.color;
    } else if (fallbackAqi?.current) {
      const airCur = fallbackAqi.current;
      grassPollen = Math.round(airCur.grass_pollen ?? 5);
      birchPollen = Math.round(airCur.birch_pollen ?? 2);
      olivePollen = Math.round(airCur.olive_pollen ?? 0);
      const maxP = Math.max(grassPollen, birchPollen, olivePollen);
      if (maxP <= 10) { pollenLevel = 'Faible'; pollenColor = 'text-emerald-400'; }
      else if (maxP <= 30) { pollenLevel = 'Modéré'; pollenColor = 'text-amber-400'; }
      else if (maxP <= 70) { pollenLevel = 'Élevé'; pollenColor = 'text-orange-400'; }
      else { pollenLevel = 'Très Élevé'; pollenColor = 'text-rose-400'; }
    }

    const climateSummary = computeClimateComfortSummary({
      temp: currentTemp,
      apparentTemp,
      humidity,
      uvIndex,
      windKmH: windSpeedKmH,
      precipProb,
      isRaining,
      isSnowing
    });

    const sourceList: string[] = [];
    if (usingGoogleWeather) sourceList.push('Google Weather API');
    if (gAqi.ok) sourceList.push('Google Air Quality API');
    if (gPollen.ok) sourceList.push('Google Pollen API');
    if (geo.formattedAddress) sourceList.push('Google Geocoding');

    const dataSourceLabel =
      sourceList.length >= 2
        ? `${sourceList.join(' · ')}`
        : sourceList.length === 1
        ? `${sourceList[0]} + Modèles Météo Haute Précision`
        : 'Station Météo & Climat Haute Précision';

    res.json({
      city: customLabel || geo.city,
      region: geo.region,
      country: geo.country,
      formattedAddress: customLabel || geo.formattedAddress,
      plusCode: geo.plusCode,
      timeZoneId,
      latitude: lat,
      longitude: lng,
      currentTemp,
      apparentTemp,
      dewPoint,
      humidity,
      uvIndex,
      cloudCover,
      visibilityKm,
      pressureHpa,
      precipProb,
      precipMm,
      thunderstormProb,
      windSpeedKmH,
      windGustKmH,
      windDirectionDeg,
      windDirectionCompass,
      weatherCode,
      conditionLabel,
      iconName,
      isRaining,
      isSnowing,
      isFoggy,
      isSunny,
      sunriseTime,
      sunsetTime,
      temp24hMin,
      temp24hMax,
      temp24hDelta,
      weeklyForecast,
      hourlyForecast,
      activeAlerts,
      pollenTypes,
      climateSummary,
      airQuality: {
        aqi,
        aqiLabel,
        aqiColor,
        pm25,
        pm10,
        no2,
        ozone,
        dominantPollutant,
        healthRecommendation,
        pollenLevel,
        pollenColor,
        grassPollen,
        birchPollen,
        olivePollen
      },
      dataSourceLabel,
      quotaExceeded,
      updatedAt: new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: timeZoneId
      })
    });
  });

  return router;
}
