import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useApiLoadingStatus,
  APILoadingStatus,
  type MapMouseEvent
} from '@vis.gl/react-google-maps';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid
} from 'recharts';
import {
  fetchFullWeather,
  saveWeatherLocation,
  type WeatherData
} from '../services/weatherService';

interface GoogleMapsWeatherModalProps {
  isOpen: boolean;
  initialWeather: WeatherData;
  onClose: () => void;
  onApplyWeatherLocation: (updatedWeather: WeatherData, isGps: boolean) => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

function dispatchQuotaWarningIfNeeded(err: unknown): void {
  if (typeof window === 'undefined') return;
  const msg = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string; status?: string } | null)?.code || (err as { status?: string } | null)?.status || '';
  if (
    code === 'OVER_QUERY_LIMIT' ||
    code === 'RESOURCE_EXHAUSTED' ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

interface PlacesSearchBarProps {
  onSelectCoordinates: (coords: {
    lat: number;
    lng: number;
    label?: string;
    viewport?: google.maps.LatLngBounds | null;
  }) => void;
}

const PlacesNewSearchBar: React.FC<PlacesSearchBarProps> = ({ onSelectCoordinates }) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib || !query.trim() || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setSearchError(null);
        setIsSearching(true);
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query.trim(),
          language: 'fr',
          sessionToken: sessionTokenRef.current
        });
        setSuggestions(res.suggestions || []);
      } catch (err) {
        dispatchQuotaWarningIfNeeded(err);
        setSearchError('Suggestions indisponibles pour cette requête.');
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 260);

    return () => clearTimeout(timeout);
  }, [placesLib, query]);

  const handleChooseSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'viewport']
      });
      const loc = place.location;
      if (loc) {
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const label =
          place.displayName ||
          suggestion.placePrediction.mainText?.text ||
          place.formattedAddress ||
          undefined;
        onSelectCoordinates({
          lat,
          lng,
          label: typeof label === 'string' ? label : undefined,
          viewport: place.viewport ?? null
        });
      }
      setQuery(suggestion.placePrediction.text?.text || '');
      setSuggestions([]);
      sessionTokenRef.current = null;
    } catch (err) {
      dispatchQuotaWarningIfNeeded(err);
      setSearchError('Impossible de charger les coordonnées de ce lieu.');
    }
  };

  return (
    <div className="relative w-full">
      <div className="flex items-center gap-2 rounded-xl bg-[#0b1120] border border-[#d4af37]/35 focus-within:border-[#f2ca50] px-3 py-2 transition-colors">
        <span className="material-symbols-outlined text-[#f2ca50] text-lg shrink-0">search</span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher une ville, un quartier, une adresse précise..."
          className="w-full bg-transparent text-xs sm:text-sm text-[#dce2f8] placeholder-[#94a3b8] focus:outline-none"
          aria-label="Rechercher un lieu précis sur Google Maps"
        />
        {isSearching && (
          <span className="material-symbols-outlined text-sm text-[#f2ca50] animate-spin">
            progress_activity
          </span>
        )}
        {query && !isSearching && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
            }}
            className="text-[#94a3b8] hover:text-white cursor-pointer"
            aria-label="Effacer la recherche"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        )}
      </div>

      {searchError && (
        <p className="mt-1 text-[11px] text-amber-300">{searchError}</p>
      )}

      {suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 mt-1.5 max-h-56 overflow-y-auto rounded-xl bg-[#10182b] border border-[#d4af37]/40 shadow-2xl z-30 divide-y divide-white/5">
          {suggestions.map((suggestion, idx) => (
            <li key={suggestion.placePrediction?.placeId || idx}>
              <button
                type="button"
                onClick={() => void handleChooseSuggestion(suggestion)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#1c263f] transition-colors flex items-start gap-2.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm text-[#f2ca50] mt-0.5 shrink-0">
                  location_on
                </span>
                <span className="text-xs text-[#dce2f8] leading-snug">
                  {suggestion.placePrediction?.text?.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

interface MapCameraSyncProps {
  center: { lat: number; lng: number };
  viewport?: google.maps.LatLngBounds | null;
}

const MapCameraSync: React.FC<MapCameraSyncProps> = ({ center, viewport }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    if (viewport) {
      map.fitBounds(viewport);
    } else {
      map.panTo(center);
    }
  }, [map, center, viewport]);

  return null;
};

interface MapViewportContentProps {
  coords: { lat: number; lng: number };
  viewport: google.maps.LatLngBounds | null;
  weather: WeatherData;
  mapTypeId: 'roadmap' | 'terrain' | 'hybrid';
  onPickPoint: (lat: number, lng: number) => void;
  onSelectFromSearch: (coords: {
    lat: number;
    lng: number;
    label?: string;
    viewport?: google.maps.LatLngBounds | null;
  }) => void;
}

const MapViewportContent: React.FC<MapViewportContentProps> = ({
  coords,
  viewport,
  weather,
  mapTypeId,
  onPickPoint,
  onSelectFromSearch
}) => {
  const status = useApiLoadingStatus();
  const [markerElement, setMarkerElement] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [infoOpen, setInfoOpen] = useState(true);

  const markerRef = useCallback((m: google.maps.marker.AdvancedMarkerElement | null) => {
    setMarkerElement(m);
  }, []);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE || status === APILoadingStatus.FAILED) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  const handleMapClick = (ev: MapMouseEvent) => {
    const latLng = ev.detail?.latLng;
    if (latLng) {
      onPickPoint(latLng.lat, latLng.lng);
      setInfoOpen(true);
    }
  };

  return (
    <div className="space-y-2.5">
      <PlacesNewSearchBar onSelectCoordinates={onSelectFromSearch} />

      <div className="relative rounded-2xl overflow-hidden border border-[#d4af37]/35 shadow-xl bg-[#090e1a]">
        {(status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) ? (
          <div className="h-[340px] sm:h-[400px] lg:h-[460px] w-full flex flex-col items-center justify-center p-6 text-center gap-3">
            <span className="material-symbols-outlined text-4xl text-amber-400">map_off</span>
            <p className="text-sm font-serif text-[#dce2f8]">
              La carte Google Maps n&apos;a pas pu s&apos;afficher pour le moment.
            </p>
            <p className="text-xs text-[#94a3b8] max-w-md">
              Vous pouvez néanmoins consulter les prévisions météo et climatiques détaillées à droite ou réessayer dans quelques instants.
            </p>
          </div>
        ) : (
          <div className="h-[340px] sm:h-[400px] lg:h-[460px] w-full">
            <GoogleMap
              defaultCenter={coords}
              defaultZoom={12}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapTypeId}
              gestureHandling="greedy"
              streetViewControl={false}
              fullscreenControl={true}
              mapTypeControl={false}
              onClick={handleMapClick}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              <MapCameraSync center={coords} viewport={viewport} />
              <AdvancedMarker
                ref={markerRef}
                position={coords}
                onClick={() => setInfoOpen((prev) => !prev)}
                title={`${weather.city} — ${weather.currentTemp}°C`}
              >
                <Pin
                  background="#f2ca50"
                  borderColor="#3c2f00"
                  glyphColor="#0c1322"
                  scale={1.15}
                >
                  <span className="text-[11px] font-bold font-mono text-[#0c1322]">
                    {weather.currentTemp}°
                  </span>
                </Pin>
              </AdvancedMarker>

              {infoOpen && markerElement && (
                <InfoWindow
                  anchor={markerElement}
                  maxWidth={250}
                  onCloseClick={() => setInfoOpen(false)}
                >
                  <div className="text-[#0c1322] p-0.5 space-y-1">
                    <div className="font-bold text-xs leading-tight">
                      {weather.city} {weather.country ? `(${weather.country})` : ''}
                    </div>
                    <div className="text-[11px] text-slate-700">
                      {weather.currentTemp}°C · {weather.conditionLabel}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      Vent {weather.windSpeedKmH} km/h · Hum. {weather.humidity}% · UV {weather.uvIndex ?? 0}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </div>
        )}

        <div className="bg-[#0b1120]/95 border-t border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#cbd5e1]">
          <span className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm text-[#f2ca50]">touch_app</span>
            <span>Cliquez n&apos;importe où sur la carte pour analyser l&apos;endroit exact</span>
          </span>
          <span className="font-mono text-[#f2ca50]">
            {coords.lat.toFixed(4)}°, {coords.lng.toFixed(4)}°
          </span>
        </div>
      </div>
    </div>
  );
};

export const GoogleMapsWeatherModal: React.FC<GoogleMapsWeatherModalProps> = ({
  isOpen,
  initialWeather,
  onClose,
  onApplyWeatherLocation
}) => {
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: initialWeather.latitude,
    lng: initialWeather.longitude
  });
  const [viewport, setViewport] = useState<google.maps.LatLngBounds | null>(null);
  const [weather, setWeather] = useState<WeatherData>(initialWeather);
  const [loadingWeather, setLoadingWeather] = useState<boolean>(false);
  const [isGpsPoint, setIsGpsPoint] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'terrain' | 'hybrid'>('terrain');

  useEffect(() => {
    if (!isOpen) return;
    setCoords({ lat: initialWeather.latitude, lng: initialWeather.longitude });
    setWeather(initialWeather);
  }, [isOpen, initialWeather]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const loadPointForecast = useCallback(
    async (lat: number, lng: number, overrideLabel?: string, fromGps = false) => {
      setLoadingWeather(true);
      setGpsError(null);
      setCoords({ lat, lng });
      setIsGpsPoint(fromGps);
      try {
        const fresh = await fetchFullWeather(lat, lng, overrideLabel);
        setWeather(fresh);
      } finally {
        setLoadingWeather(false);
      }
    },
    []
  );

  const handleUseMyGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsError('La géolocalisation GPS n’est pas disponible sur ce navigateur.');
      return;
    }
    setLoadingWeather(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setViewport(null);
        void loadPointForecast(pos.coords.latitude, pos.coords.longitude, undefined, true);
      },
      () => {
        setLoadingWeather(false);
        setGpsError('Autorisation GPS refusée ou signal indisponible. Cliquez directement sur la carte.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleApplyToBar = () => {
    saveWeatherLocation({
      lat: coords.lat,
      lng: coords.lng,
      label: weather.city,
      isGps: isGpsPoint
    });
    onApplyWeatherLocation(weather, isGpsPoint);
    onClose();
  };

  if (!isOpen) return null;

  const hourlyChartData = (weather.hourlyForecast || []).slice(0, 14).map((h) => ({
    hour: h.hourLabel,
    temp: h.temp,
    pluie: h.precipProb
  }));

  const comfortToneClasses: Record<string, string> = {
    emerald: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
    amber: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
    sky: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
    rose: 'bg-rose-500/15 border-rose-400/40 text-rose-200'
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Observatoire Google Maps Météo et Climat Localisé"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl bg-[#0d1426] border border-[#d4af37]/45 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <header className="px-4 sm:px-6 py-3.5 bg-[#090f1d] border-b border-[#d4af37]/25 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#f2ca50]/15 border border-[#f2ca50]/45 flex items-center justify-center text-[#f2ca50] shrink-0">
              <span className="material-symbols-outlined text-xl">travel_explore</span>
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-base sm:text-lg font-bold text-[#f2ca50] truncate">
                Google Maps · Prévision Météo & Climat Localisé
              </h2>
              <p className="text-[11px] text-[#cbd5e1] truncate">
                {weather.formattedAddress || `${weather.city}${weather.region ? `, ${weather.region}` : ''}`}
                {weather.plusCode ? ` · Plus Code ${weather.plusCode}` : ''}
                {weather.timeZoneId ? ` · ${weather.timeZoneId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Map Type Selector */}
            <div className="inline-flex rounded-xl bg-[#131d35] border border-white/10 p-0.5 text-[11px]">
              {(
                [
                  { id: 'terrain', label: 'Relief' },
                  { id: 'roadmap', label: 'Carte' },
                  { id: 'hybrid', label: 'Satellite' }
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setMapTypeId(mode.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                    mapTypeId === mode.id
                      ? 'bg-[#f2ca50] text-[#0c1322] font-bold'
                      : 'text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleUseMyGps}
              disabled={loadingWeather}
              className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">my_location</span>
              <span>Ma position GPS</span>
            </button>

            <button
              type="button"
              onClick={handleApplyToBar}
              className="px-3.5 py-1.5 rounded-xl bg-[#f2ca50] hover:bg-[#ffe088] text-[#0c1322] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">check_circle</span>
              <span>Suivre ce lieu</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/10 text-[#cbd5e1] hover:text-rose-200 flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Fermer la carte météo Google Maps"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>
        </header>

        {/* Main Content Grid */}
        <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Interactive Google Map */}
          <div className="lg:col-span-6 space-y-3">
            {MAPS_API_KEY ? (
              <APIProvider
                apiKey={MAPS_API_KEY}
                language="fr"
                region="FR"
                libraries={['marker', 'places']}
              >
                <MapViewportContent
                  coords={coords}
                  viewport={viewport}
                  weather={weather}
                  mapTypeId={mapTypeId}
                  onPickPoint={(lat, lng) => {
                    setViewport(null);
                    void loadPointForecast(lat, lng, undefined, false);
                  }}
                  onSelectFromSearch={({ lat, lng, label, viewport: vp }) => {
                    setViewport(vp || null);
                    void loadPointForecast(lat, lng, label, false);
                  }}
                />
              </APIProvider>
            ) : (
              <div className="h-[340px] rounded-2xl border border-amber-400/35 bg-[#090e1a] p-6 flex flex-col items-center justify-center text-center gap-2">
                <span className="material-symbols-outlined text-3xl text-amber-400">vpn_key_alert</span>
                <p className="text-sm text-[#dce2f8] font-medium">
                  Clé Google Maps non détectée dans cet environnement.
                </p>
              </div>
            )}

            {gpsError && (
              <div className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/35 rounded-xl px-3.5 py-2 flex items-center gap-2">
                <span className="material-symbols-outlined text-sm text-amber-300">info</span>
                <span>{gpsError}</span>
              </div>
            )}

            {/* Verification strip of EXACT forecasted spot */}
            <div className="rounded-xl bg-[#11192e] border border-white/10 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono uppercase tracking-wider text-[10px] text-[#f2ca50] font-bold">
                  Localisation exacte analysée
                </span>
                <span className="text-[10px] text-emerald-300 font-mono">
                  Maj {weather.updatedAt}
                </span>
              </div>
              <p className="font-serif font-semibold text-sm text-white">
                {weather.formattedAddress || `${weather.city}, ${weather.region}`}
              </p>
              <p className="text-[11px] text-[#94a3b8]">
                {weather.dataSourceLabel || 'Google Maps Platform Weather & Climat'}
              </p>
            </div>
          </div>

          {/* Right Column: Precision Weather, Climate, Alerts & 24h/7d Forecasts */}
          <div className="lg:col-span-6 space-y-4">
            {loadingWeather && (
              <div className="rounded-xl bg-[#f2ca50]/10 border border-[#f2ca50]/40 px-3.5 py-2 flex items-center gap-2.5 text-xs text-[#f2ca50]">
                <span className="material-symbols-outlined text-base animate-spin">progress_activity</span>
                <span>Calcul des données météo, climat et qualité de l&apos;air pour ce point précis...</span>
              </div>
            )}

            {/* Active Severe Weather Alerts with Mandatory DataSource Attribution */}
            {weather.activeAlerts && weather.activeAlerts.length > 0 && (
              <div className="space-y-2">
                {weather.activeAlerts.map((alert) => (
                  <div
                    key={alert.alertId}
                    className="rounded-xl bg-rose-950/50 border border-rose-500/50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-rose-200">
                        <span className="material-symbols-outlined text-base text-rose-400">warning</span>
                        <span>Alerte Météo · {alert.title}</span>
                      </span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-rose-500/25 text-rose-200">
                        {alert.severity}
                      </span>
                    </div>
                    {alert.description && (
                      <p className="text-xs text-rose-100/90 line-clamp-3">{alert.description}</p>
                    )}
                    <p className="text-[11px] text-rose-200/80">
                      Source :{' '}
                      <a
                        href={alert.sourceUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-semibold hover:text-white"
                      >
                        {alert.sourceName}
                      </a>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Primary Temperature & Climate Snapshot */}
            <div className="rounded-2xl bg-[#11192e] border border-[#d4af37]/30 p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-4xl sm:text-5xl font-serif font-bold text-white">
                      {weather.currentTemp}°C
                    </span>
                    <span className="text-xs text-[#cbd5e1] font-serif italic">
                      Ressenti {weather.apparentTemp}°C
                    </span>
                  </div>
                  <p className="text-sm text-[#f2ca50] font-medium mt-1">
                    {weather.conditionLabel}
                  </p>
                  {(typeof weather.temp24hMin === 'number' || typeof weather.temp24hMax === 'number') && (
                    <p className="text-[11px] text-[#94a3b8] mt-0.5">
                      Dernières 24h : min {weather.temp24hMin ?? '--'}°C / max {weather.temp24hMax ?? '--'}°C
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <span className="material-symbols-outlined text-4xl text-[#f2ca50]">
                    {weather.iconName}
                  </span>
                  {(weather.sunriseTime || weather.sunsetTime) && (
                    <span className="text-[10px] font-mono text-[#cbd5e1]">
                      ☀ {weather.sunriseTime ?? '--'} / ☽ {weather.sunsetTime ?? '--'}
                    </span>
                  )}
                </div>
              </div>

              {/* Climate Comfort Synthesis */}
              {weather.climateSummary && (
                <div
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    comfortToneClasses[weather.climateSummary.badgeTone] || comfortToneClasses.emerald
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm">thermostat</span>
                    <span>{weather.climateSummary.badgeLabel}</span>
                  </div>
                  <p className="font-medium">{weather.climateSummary.headline}</p>
                  <p className="opacity-90 text-[11px]">{weather.climateSummary.advisory}</p>
                </div>
              )}

              {/* Precision Microclimate Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-xl bg-[#0b1120] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#94a3b8]">Vent & Rafales</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {weather.windSpeedKmH} km/h {weather.windDirectionCompass}
                  </div>
                  {typeof weather.windGustKmH === 'number' && (
                    <div className="text-[10px] text-sky-300 font-mono">
                      Raf. {weather.windGustKmH} km/h
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-[#0b1120] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#94a3b8]">Humidité / Rosée</div>
                  <div className="font-mono font-bold text-white mt-0.5">{weather.humidity}%</div>
                  <div className="text-[10px] text-[#cbd5e1] font-mono">
                    Rosée {typeof weather.dewPoint === 'number' ? `${weather.dewPoint}°C` : '--'}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0b1120] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#94a3b8]">Indice UV & Nuages</div>
                  <div className="font-mono font-bold text-amber-300 mt-0.5">
                    UV {weather.uvIndex ?? 0}
                  </div>
                  <div className="text-[10px] text-[#cbd5e1] font-mono">
                    Nuages {weather.cloudCover ?? 0}%
                  </div>
                </div>

                <div className="rounded-xl bg-[#0b1120] border border-white/10 p-2.5">
                  <div className="text-[10px] text-[#94a3b8]">Pression & Visibilité</div>
                  <div className="font-mono font-bold text-white mt-0.5">
                    {weather.pressureHpa ?? 1016} hPa
                  </div>
                  <div className="text-[10px] text-[#cbd5e1] font-mono">
                    Visib. {weather.visibilityKm ?? 16} km
                  </div>
                </div>
              </div>
            </div>

            {/* 24h Climate Curve Chart (Recharts) */}
            {hourlyChartData.length > 0 && (
              <div className="rounded-2xl bg-[#11192e] border border-white/10 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-serif font-bold text-[#f2ca50]">
                    Évolution Climatique Horaire (Température °C & Pluie %)
                  </h3>
                  <span className="text-[10px] font-mono text-[#94a3b8]">Prochaines heures</span>
                </div>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={hourlyChartData} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gmpTempGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f2ca50" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#f2ca50" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="gmpRainGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="hour" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <RechartsTooltip
                        contentStyle={{
                          backgroundColor: '#090f1d',
                          borderColor: 'rgba(212,175,55,0.4)',
                          borderRadius: '10px',
                          fontSize: '11px',
                          color: '#dce2f8'
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="temp"
                        name="Temp (°C)"
                        stroke="#f2ca50"
                        strokeWidth={2}
                        fill="url(#gmpTempGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="pluie"
                        name="Pluie (%)"
                        stroke="#38bdf8"
                        strokeWidth={1.5}
                        fill="url(#gmpRainGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Air Quality & Pollen */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#11192e] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-serif font-bold text-emerald-300">
                    Qualité de l&apos;Air
                  </span>
                  <span className="text-[11px] font-mono font-bold text-white">
                    AQI {weather.airQuality.aqi} · {weather.airQuality.aqiLabel}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-[10px] font-mono">
                  <div className="rounded bg-[#0b1120] p-1.5">
                    <div className="text-[#94a3b8]">PM2.5</div>
                    <div className="font-bold text-white">{weather.airQuality.pm25}</div>
                  </div>
                  <div className="rounded bg-[#0b1120] p-1.5">
                    <div className="text-[#94a3b8]">PM10</div>
                    <div className="font-bold text-white">{weather.airQuality.pm10}</div>
                  </div>
                  <div className="rounded bg-[#0b1120] p-1.5">
                    <div className="text-[#94a3b8]">NO₂</div>
                    <div className="font-bold text-white">{weather.airQuality.no2}</div>
                  </div>
                  <div className="rounded bg-[#0b1120] p-1.5">
                    <div className="text-[#94a3b8]">O₃</div>
                    <div className="font-bold text-white">{weather.airQuality.ozone}</div>
                  </div>
                </div>
                {weather.airQuality.healthRecommendation && (
                  <p className="text-[11px] text-[#cbd5e1] leading-snug">
                    {weather.airQuality.healthRecommendation}
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-[#11192e] border border-white/10 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-serif font-bold text-amber-300">
                    Pollen & Allergènes
                  </span>
                  <span className="text-[11px] font-mono font-bold text-white">
                    Risque {weather.airQuality.pollenLevel}
                  </span>
                </div>
                {weather.pollenTypes && weather.pollenTypes.length > 0 ? (
                  <div className="space-y-1 text-[11px]">
                    {weather.pollenTypes.map((pt) => (
                      <div key={pt.code} className="flex items-center justify-between">
                        <span className="text-[#cbd5e1]">{pt.labelFr}</span>
                        <span className="font-mono text-amber-200">
                          UPI {pt.upiValue}/5 · {pt.categoryLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-mono">
                    <div className="rounded bg-[#0b1120] p-1.5">
                      <div className="text-[#94a3b8]">Graminées</div>
                      <div className="font-bold text-white">{weather.airQuality.grassPollen}</div>
                    </div>
                    <div className="rounded bg-[#0b1120] p-1.5">
                      <div className="text-[#94a3b8]">Bouleau</div>
                      <div className="font-bold text-white">{weather.airQuality.birchPollen}</div>
                    </div>
                    <div className="rounded bg-[#0b1120] p-1.5">
                      <div className="text-[#94a3b8]">Olivier</div>
                      <div className="font-bold text-white">{weather.airQuality.olivePollen}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Compact 7-Day Daily Forecast */}
            <div className="rounded-2xl bg-[#11192e] border border-white/10 p-3.5 space-y-2">
              <h3 className="text-xs font-serif font-bold text-[#f2ca50]">
                Tendance 7 Jours sur ce Point Géographique
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                {weather.weeklyForecast.map((day) => (
                  <div
                    key={day.dateKey}
                    className="rounded-xl bg-[#0b1120] border border-white/10 p-2 text-center space-y-1"
                  >
                    <div className="text-[10px] font-bold text-white truncate">{day.dayName}</div>
                    <span className="material-symbols-outlined text-lg text-[#f2ca50]">
                      {day.iconName}
                    </span>
                    <div className="text-[11px] font-mono font-bold">
                      <span className="text-amber-300">{day.tempMax}°</span>
                      <span className="text-slate-500"> / </span>
                      <span className="text-sky-300">{day.tempMin}°</span>
                    </div>
                    <div className="text-[9px] font-mono text-[#94a3b8]">
                      💧{day.precipProb}% · 💨{day.windMaxKmH}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
