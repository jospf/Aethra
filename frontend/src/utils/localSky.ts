import SunCalc from 'suncalc';

export interface LocalSkySnapshot {
    sunrise: Date | null;
    sunset: Date | null;
    solarNoon: Date | null;
    goldenHourMorning: Date | null;
    goldenHourEvening: Date | null;
    dawn: Date | null;
    dusk: Date | null;
    daylightMinutes: number | null;
    sunAltitudeDeg: number;
    sunAzimuthDeg: number;
    sunCompass: string;
    moonrise: Date | null;
    moonset: Date | null;
    moonAlwaysUp: boolean;
    moonAlwaysDown: boolean;
    moonAltitudeDeg: number;
    moonAzimuthDeg: number;
    moonIllumination: number;
}

const COMPASS_16 = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'
] as const;

export function azimuthToCompass(azimuthDeg: number): string {
    const normalized = ((azimuthDeg % 360) + 360) % 360;
    const idx = Math.round(normalized / 22.5) % 16;
    return COMPASS_16[idx] ?? 'N';
}

function validDate(d: Date | undefined | null): Date | null {
    return d instanceof Date && Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Computes local solar & lunar sky ephemeris for a given Home Location and timestamp.
 */
export function computeLocalSkySnapshot(
    lat: number,
    lon: number,
    now: Date = new Date()
): LocalSkySnapshot {
    const sunTimes = SunCalc.getTimes(now, lat, lon);
    const sunPos = SunCalc.getPosition(now, lat, lon);
    const moonTimes = SunCalc.getMoonTimes(now, lat, lon);
    const moonPos = SunCalc.getMoonPosition(now, lat, lon);
    const moonIllum = SunCalc.getMoonIllumination(now);

    const sunrise = validDate(sunTimes.sunrise);
    const sunset = validDate(sunTimes.sunset);
    const daylightMinutes =
        sunrise && sunset && sunset.getTime() > sunrise.getTime()
            ? Math.round((sunset.getTime() - sunrise.getTime()) / 60000)
            : null;

    // SunCalc azimuth is radians measured clockwise from South; convert to North = 0°
    const sunAzimuthDeg = (((sunPos.azimuth * 180) / Math.PI + 180) % 360 + 360) % 360;
    const moonAzimuthDeg = (((moonPos.azimuth * 180) / Math.PI + 180) % 360 + 360) % 360;

    return {
        sunrise,
        sunset,
        solarNoon: validDate(sunTimes.solarNoon),
        goldenHourMorning: validDate(sunTimes.goldenHourEnd),
        goldenHourEvening: validDate(sunTimes.goldenHour),
        dawn: validDate(sunTimes.dawn),
        dusk: validDate(sunTimes.dusk),
        daylightMinutes,
        sunAltitudeDeg: Math.round(((sunPos.altitude * 180) / Math.PI) * 10) / 10,
        sunAzimuthDeg: Math.round(sunAzimuthDeg * 10) / 10,
        sunCompass: azimuthToCompass(sunAzimuthDeg),
        moonrise: validDate(moonTimes.rise),
        moonset: validDate(moonTimes.set),
        moonAlwaysUp: Boolean(moonTimes.alwaysUp),
        moonAlwaysDown: Boolean(moonTimes.alwaysDown),
        moonAltitudeDeg: Math.round(((moonPos.altitude * 180) / Math.PI) * 10) / 10,
        moonAzimuthDeg: Math.round(moonAzimuthDeg * 10) / 10,
        moonIllumination: moonIllum.fraction
    };
}
