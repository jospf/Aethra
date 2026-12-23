import { cityLightsLayer } from './cityLightsLayer';
import { terminatorLayer } from './terminatorLayer';
import { precipitationLayer } from './precipitationLayer';
import { auroraLayer } from './auroraLayer';
import { cablesLayer } from './cablesLayer';
import { timezonesLayer } from './timezonesLayer';
import { dateLineLayer } from './dateLineLayer';
import { earthquakesLayer } from './earthquakesLayer';
import { volcanoesLayer } from './volcanoesLayer';
import { shipsLayer } from './shipsLayer';
import { flightsLayer } from './flightsLayer';
import { satellitesLayer } from './satellitesLayer';
import { sunMoonLayer } from './sunMoonLayer';

/**
 * Ordered declarative MapLibre layer registry (bottom-to-top z-order).
 */
export const MAP_LAYERS = [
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
