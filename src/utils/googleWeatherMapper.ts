export interface CoordinatePoint {
  lat: number;
  lng: number;
}

export interface WeatherAlertItem {
  alertId: string;
  title: string;
  eventType: string;
  severity: string;
  areaName: string;
  description: string;
  startTime?: string;
  expirationTime?: string;
  sourceName: string;
  sourceUri: string;
}

export interface HourlyClimatePoint {
  hourLabel: string;
  isoTime: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  precipProb: number;
  precipMm: number;
  windKmH: number;
  uvIndex: number;
  cloudCover: number;
  conditionLabel: string;
  iconName: string;
}

export interface PollenCategoryItem {
  code: 'GRASS' | 'TREE' | 'WEED' | string;
  labelFr: string;
  upiValue: number;
  categoryLabel: string;
  inSeason: boolean;
  recommendation?: string;
}

export interface ClimateComfortSummary {
  badgeLabel: string;
  badgeTone: 'emerald' | 'amber' | 'sky' | 'rose';
  headline: string;
  advisory: string;
  uvRiskLabel: string;
}

export function isValidCoordinates(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function cardinalToFrenchCompass(cardinal?: string | null, degrees?: number): string {
  const map: Record<string, string> = {
    NORTH: 'N',
    NORTH_NORTHEAST: 'NNE',
    NORTHEAST: 'NE',
    EAST_NORTHEAST: 'ENE',
    EAST: 'E',
    EAST_SOUTHEAST: 'ESE',
    SOUTHEAST: 'SE',
    SOUTH_SOUTHEAST: 'SSE',
    SOUTH: 'S',
    SOUTH_SOUTHWEST: 'SSO',
    SOUTHWEST: 'SO',
    WEST_SOUTHWEST: 'OSO',
    WEST: 'O',
    WEST_NORTHWEST: 'ONO',
    NORTHWEST: 'NO',
    NORTH_NORTHWEST: 'NNO'
  };
  if (cardinal && map[cardinal]) {
    return map[cardinal];
  }
  if (typeof degrees === 'number' && Number.isFinite(degrees)) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const normalized = ((degrees % 360) + 360) % 360;
    return dirs[Math.round(normalized / 45) % 8];
  }
  return 'N';
}

export function mapGoogleWeatherCondition(
  conditionType?: string | null,
  isDaytime = true
): {
  labelFr: string;
  iconName: string;
  wmoCode: number;
  isRaining: boolean;
  isSnowing: boolean;
  isFoggy: boolean;
  isSunny: boolean;
} {
  const normalized = (conditionType || '').toUpperCase().trim();

  switch (normalized) {
    case 'CLEAR':
    case 'MOSTLY_CLEAR':
      return {
        labelFr: isDaytime ? 'Ensoleillé' : 'Ciel Dégagé',
        iconName: isDaytime ? 'wb_sunny' : 'bedtime',
        wmoCode: 0,
        isRaining: false,
        isSnowing: false,
        isFoggy: false,
        isSunny: isDaytime
      };
    case 'PARTLY_CLOUDY':
      return {
        labelFr: 'Partiellement Nuageux',
        iconName: isDaytime ? 'partly_cloudy_day' : 'nights_stay',
        wmoCode: 2,
        isRaining: false,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'MOSTLY_CLOUDY':
    case 'CLOUDY':
      return {
        labelFr: normalized === 'MOSTLY_CLOUDY' ? 'Très Nuageux' : 'Couvert',
        iconName: 'cloud',
        wmoCode: 3,
        isRaining: false,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'WINDY':
      return {
        labelFr: 'Venteux',
        iconName: 'air',
        wmoCode: 2,
        isRaining: false,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'WIND_AND_RAIN':
    case 'LIGHT_RAIN_SHOWERS':
    case 'CHANCE_OF_SHOWERS':
    case 'SCATTERED_SHOWERS':
    case 'RAIN_SHOWERS':
    case 'HEAVY_RAIN_SHOWERS':
      return {
        labelFr: normalized === 'HEAVY_RAIN_SHOWERS' ? 'Fortes Averses' : 'Averses',
        iconName: 'rainy',
        wmoCode: 80,
        isRaining: true,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'LIGHT_RAIN':
    case 'LIGHT_TO_MODERATE_RAIN':
      return {
        labelFr: 'Pluie Légère',
        iconName: 'rainy',
        wmoCode: 61,
        isRaining: true,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'RAIN':
    case 'MODERATE_TO_HEAVY_RAIN':
    case 'HEAVY_RAIN':
    case 'RAIN_PERIODICALLY_HEAVY':
      return {
        labelFr: normalized.includes('HEAVY') ? 'Pluie Forte' : 'Pluie Modérée',
        iconName: 'water_drop',
        wmoCode: normalized.includes('HEAVY') ? 65 : 63,
        isRaining: true,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'LIGHT_SNOW_SHOWERS':
    case 'CHANCE_OF_SNOW_SHOWERS':
    case 'SCATTERED_SNOW_SHOWERS':
    case 'SNOW_SHOWERS':
    case 'HEAVY_SNOW_SHOWERS':
    case 'LIGHT_TO_MODERATE_SNOW':
    case 'MODERATE_TO_HEAVY_SNOW':
    case 'SNOW':
    case 'LIGHT_SNOW':
    case 'HEAVY_SNOW':
    case 'SNOWSTORM':
    case 'SNOW_PERIODICALLY_HEAVY':
    case 'HEAVY_SNOW_STORM':
    case 'BLOWING_SNOW':
    case 'RAIN_AND_SNOW':
      return {
        labelFr: normalized === 'RAIN_AND_SNOW' ? 'Pluie & Neige Mêlées' : 'Neige',
        iconName: 'ac_unit',
        wmoCode: 73,
        isRaining: false,
        isSnowing: true,
        isFoggy: false,
        isSunny: false
      };
    case 'HAIL':
    case 'HAIL_SHOWERS':
    case 'THUNDERSTORM':
    case 'THUNDERSHOWER':
    case 'LIGHT_THUNDERSTORM_RAIN':
    case 'SCATTERED_THUNDERSTORMS':
    case 'HEAVY_THUNDERSTORM':
      return {
        labelFr: normalized.includes('HAIL') ? 'Orages & Grêle' : 'Orages',
        iconName: 'thunderstorm',
        wmoCode: 95,
        isRaining: true,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
    case 'FOG':
    case 'MIST':
    case 'HAZE':
      return {
        labelFr: 'Brouillard / Brume',
        iconName: 'foggy',
        wmoCode: 45,
        isRaining: false,
        isSnowing: false,
        isFoggy: true,
        isSunny: false
      };
    default:
      return {
        labelFr: 'Temps Variable',
        iconName: 'partly_cloudy_day',
        wmoCode: 2,
        isRaining: false,
        isSnowing: false,
        isFoggy: false,
        isSunny: false
      };
  }
}

export function evaluateUvRisk(uvIndex: number): string {
  if (uvIndex <= 2) return 'Faible';
  if (uvIndex <= 5) return 'Modéré';
  if (uvIndex <= 7) return 'Élevé';
  if (uvIndex <= 10) return 'Très Élevé';
  return 'Extrême';
}

export function evaluateUniversalAqiToDisplay(uaqi: number): {
  label: string;
  color: string;
} {
  // Google Universal AQI (0-100) has 100 = best air quality
  if (uaqi >= 80) return { label: 'Excellent', color: 'text-emerald-400' };
  if (uaqi >= 60) return { label: 'Bon', color: 'text-green-400' };
  if (uaqi >= 40) return { label: 'Modéré', color: 'text-amber-400' };
  if (uaqi >= 20) return { label: 'Dégradé', color: 'text-orange-400' };
  return { label: 'Mauvais', color: 'text-rose-400' };
}

export function mapPollenUpiToLevel(upi: number): {
  level: 'Faible' | 'Modéré' | 'Élevé' | 'Très Élevé';
  color: string;
} {
  if (upi <= 1) return { level: 'Faible', color: 'text-emerald-400' };
  if (upi === 2) return { level: 'Modéré', color: 'text-amber-400' };
  if (upi === 3) return { level: 'Élevé', color: 'text-orange-400' };
  return { level: 'Très Élevé', color: 'text-rose-400' };
}

export function computeClimateComfortSummary(params: {
  temp: number;
  apparentTemp: number;
  humidity: number;
  uvIndex: number;
  windKmH: number;
  precipProb: number;
  isRaining: boolean;
  isSnowing: boolean;
}): ClimateComfortSummary {
  const uvRiskLabel = evaluateUvRisk(params.uvIndex);

  if (params.isSnowing || params.temp <= 1) {
    return {
      badgeLabel: 'Climat Froid / Hivernal',
      badgeTone: 'sky',
      headline: `Ressenti ${params.apparentTemp}°C — Couches isolantes recommandées.`,
      advisory: `Humidité à ${params.humidity}% et vent de ${params.windKmH} km/h. Prudence sur les surfaces exposées.`,
      uvRiskLabel
    };
  }

  if (params.isRaining || params.precipProb >= 60 || params.windKmH >= 40) {
    return {
      badgeLabel: 'Vigilance Météo Active',
      badgeTone: 'amber',
      headline: `Précipitations (${params.precipProb}%) ou rafales soutenues (${params.windKmH} km/h).`,
      advisory: `Privilégiez un équipement imperméable et consultez l'évolution heure par heure ci-dessous.`,
      uvRiskLabel
    };
  }

  if (params.temp >= 30 || params.uvIndex >= 8) {
    return {
      badgeLabel: 'Chaleur & Rayonnement UV',
      badgeTone: 'rose',
      headline: `Température élevée (${params.temp}°C) et indice UV ${uvRiskLabel.toLowerCase()} (${params.uvIndex}).`,
      advisory: `Hydratation régulière et protection solaire indispensables aux heures d'ensoleillement maximal.`,
      uvRiskLabel
    };
  }

  return {
    badgeLabel: 'Confort Climatique Optimal',
    badgeTone: 'emerald',
    headline: `Conditions équilibrées (${params.temp}°C, humidité ${params.humidity}%, vent ${params.windKmH} km/h).`,
    advisory: `Indice UV ${uvRiskLabel.toLowerCase()} (${params.uvIndex}) — météo propice aux déplacements et activités extérieures.`,
    uvRiskLabel
  };
}

export function formatLocalTimeFromIso(iso?: string, timeZoneId?: string): string | undefined {
  if (!iso) return undefined;
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timeZoneId || 'UTC'
    });
  } catch {
    return undefined;
  }
}
