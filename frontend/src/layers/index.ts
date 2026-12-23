import type { MapLayerController } from '../types/telemetry';
import { auroraLayer } from './auroraLayer';
import { cablesLayer } from './cablesLayer';
import { cityLightsLayer } from './cityLightsLayer';
import { dateLineLayer } from './dateLineLayer';
import { earthquakesLayer } from './earthquakesLayer';
import { flightsLayer } from './flightsLayer';
import { precipitationLayer } from './precipitationLayer';
import { satellitesLayer } from './satellitesLayer';
import { shipsLayer } from './shipsLayer';
import { sunMoonLayer } from './sunMoonLayer';
import { terminatorLayer } from './terminatorLayer';
import { timezonesLayer } from './timezonesLayer';
import { volcanoesLayer } from './volcanoesLayer';

/**
 * Ordered declarative MapLibre layer registry (bottom-to-top z-order).
 */
export const MAP_LAYERS: MapLayerController[] = [
    cityLightsLayer,
    terminatorLayer,
    precipitationLayer,
    auroraLayer,
    cablesLayer,
    timezonesLayer,
    dateLineLayer,
    earthquakesLayer,
    volcanoesLayer,
    shipsLayer,
    flightsLayer,
    sunMoonLayer,
    satellitesLayer
];
