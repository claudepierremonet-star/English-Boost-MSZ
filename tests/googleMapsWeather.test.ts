import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isValidCoordinates,
  cardinalToFrenchCompass,
  mapGoogleWeatherCondition,
  evaluateUvRisk,
  evaluateUniversalAqiToDisplay,
  mapPollenUpiToLevel,
  computeClimateComfortSummary
} from '../src/utils/googleWeatherMapper.ts';

test('isValidCoordinates validates geographic bounds accurately', () => {
  assert.equal(isValidCoordinates(48.8566, 2.3522), true);
  assert.equal(isValidCoordinates(-90, 180), true);
  assert.equal(isValidCoordinates(90, -180), true);
  assert.equal(isValidCoordinates(91, 2), false);
  assert.equal(isValidCoordinates(48, 181), false);
  assert.equal(isValidCoordinates(Number.NaN, 2), false);
});

test('cardinalToFrenchCompass localizes Google cardinal wind directions', () => {
  assert.equal(cardinalToFrenchCompass('WEST_SOUTHWEST'), 'OSO');
  assert.equal(cardinalToFrenchCompass('NORTH_NORTHWEST'), 'NNO');
  assert.equal(cardinalToFrenchCompass(undefined, 225), 'SO');
  assert.equal(cardinalToFrenchCompass(undefined, 90), 'E');
});

test('mapGoogleWeatherCondition maps Google condition enums to French labels and flags', () => {
  const clearDay = mapGoogleWeatherCondition('CLEAR', true);
  assert.equal(clearDay.labelFr, 'Ensoleillé');
  assert.equal(clearDay.isSunny, true);
  assert.equal(clearDay.isRaining, false);

  const rain = mapGoogleWeatherCondition('HEAVY_RAIN', true);
  assert.equal(rain.labelFr, 'Pluie Forte');
  assert.equal(rain.isRaining, true);
  assert.equal(rain.wmoCode, 65);

  const snow = mapGoogleWeatherCondition('SNOW_SHOWERS', true);
  assert.equal(snow.isSnowing, true);

  const storm = mapGoogleWeatherCondition('THUNDERSTORM', true);
  assert.equal(storm.labelFr, 'Orages');
  assert.equal(storm.isRaining, true);
});

test('evaluateUniversalAqiToDisplay and mapPollenUpiToLevel classify air and pollen scales', () => {
  assert.equal(evaluateUniversalAqiToDisplay(85).label, 'Excellent');
  assert.equal(evaluateUniversalAqiToDisplay(45).label, 'Modéré');
  assert.equal(evaluateUniversalAqiToDisplay(15).label, 'Mauvais');

  assert.equal(mapPollenUpiToLevel(0).level, 'Faible');
  assert.equal(mapPollenUpiToLevel(2).level, 'Modéré');
  assert.equal(mapPollenUpiToLevel(3).level, 'Élevé');
  assert.equal(mapPollenUpiToLevel(5).level, 'Très Élevé');
  assert.equal(evaluateUvRisk(9), 'Très Élevé');
});

test('computeClimateComfortSummary produces actionable French climate guidance', () => {
  const comfortable = computeClimateComfortSummary({
    temp: 21,
    apparentTemp: 21,
    humidity: 55,
    uvIndex: 3,
    windKmH: 12,
    precipProb: 10,
    isRaining: false,
    isSnowing: false
  });
  assert.equal(comfortable.badgeTone, 'emerald');

  const rainy = computeClimateComfortSummary({
    temp: 14,
    apparentTemp: 11,
    humidity: 88,
    uvIndex: 1,
    windKmH: 38,
    precipProb: 85,
    isRaining: true,
    isSnowing: false
  });
  assert.equal(rainy.badgeTone, 'amber');
});

test('Google Maps implementation enforces gmp_mcp_codeassist_v1_aistudio attribution and zero legacy APIs', () => {
  const modalSource = fs.readFileSync(
    path.resolve('src/components/GoogleMapsWeatherModal.tsx'),
    'utf8'
  );
  const routesSource = fs.readFileSync(
    path.resolve('server/googleWeatherRoutes.ts'),
    'utf8'
  );

  assert.ok(modalSource.includes('gmp_mcp_codeassist_v1_aistudio'));
  assert.ok(modalSource.includes('mapId="DEMO_MAP_ID"'));
  assert.ok(modalSource.includes('AdvancedMarker'));
  assert.ok(modalSource.includes('AutocompleteSuggestion'));
  assert.equal(modalSource.includes('new google.maps.Marker('), false);
  assert.equal(modalSource.includes('PlacesService'), false);
  assert.ok(routesSource.includes("SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio'"));
});
