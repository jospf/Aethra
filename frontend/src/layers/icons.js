/**
 * Safe MapLibre canvas icon generators and async image loaders.
 * Always guard against destroyed map instances before calling map.addImage.
 */

export const EMPTY_FC = { type: 'FeatureCollection', features: [] };

export function isMapAlive(map) {
    return Boolean(map && map.style && !map._removed);
}

export function setLayerVisibility(map, layerId, visible) {
    if (isMapAlive(map) && map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
    }
}

export function setSourceData(map, sourceId, data) {
    if (isMapAlive(map) && data) {
        const source = map.getSource(sourceId);
        if (source && typeof source.setData === 'function') {
            source.setData(data);
        }
    }
}

export function setupVolcanoIcons(map) {
    const createTriangleIcon = (fillColor, borderColor, iconName) => {
        if (!isMapAlive(map) || map.hasImage(iconName)) return;
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = fillColor;
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(size / 2, 2);
        ctx.lineTo(size - 2, size - 2);
        ctx.lineTo(2, size - 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        map.addImage(iconName, ctx.getImageData(0, 0, size, size));
    };

    createTriangleIcon('#dc2626', '#7f1d1d', 'volcano-high');
    createTriangleIcon('#f97316', '#c2410c', 'volcano-medium');
    createTriangleIcon('#9ca3af', '#6b7280', 'volcano-low');
}

export function setupFlightIcons(map) {
    if (!isMapAlive(map) || map.hasImage('plane-icon')) return;
    const size = 24;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(12, 2);
    ctx.lineTo(16, 10);
    ctx.lineTo(22, 14);
    ctx.lineTo(12, 12);
    ctx.lineTo(2, 14);
    ctx.lineTo(8, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(15, 20);
    ctx.lineTo(9, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    map.addImage('plane-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
}

export function setupShipIcons(map) {
    if (!isMapAlive(map) || map.hasImage('ship-icon')) return;
    const size = 20;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#06b6d4';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(16, 18);
    ctx.lineTo(10, 16);
    ctx.lineTo(4, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    map.addImage('ship-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 2 });
}

export function setupTiangongIcon(map) {
    if (!isMapAlive(map) || map.hasImage('tiangong-icon')) return;
    const size = 28;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Solar panels (horizontal gold bars)
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(2, 11, 8, 6);
    ctx.fillRect(18, 11, 8, 6);

    // Core station diamond (teal/white)
    ctx.fillStyle = '#2dd4bf';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, 5);
    ctx.lineTo(19, 14);
    ctx.lineTo(14, 23);
    ctx.lineTo(9, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    map.addImage('tiangong-icon', ctx.getImageData(0, 0, size, size), { pixelRatio: 1.5 });
}

function loadImageIntoMap(map, imageName, url) {
    return new Promise((resolve) => {
        if (!isMapAlive(map) || map.hasImage(imageName)) {
            resolve(true);
            return;
        }

        const img = new Image();
        img.onload = () => {
            if (isMapAlive(map) && !map.hasImage(imageName)) {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.naturalWidth || img.width || 64;
                    canvas.height = img.naturalHeight || img.height || 64;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0);
                    map.addImage(imageName, ctx.getImageData(0, 0, canvas.width, canvas.height));
                } catch (err) {
                    console.error(`Error adding image ${imageName}:`, err);
                }
            }
            resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = url;
    });
}

export function loadISSImage(map) {
    return loadImageIntoMap(map, 'iss-icon', '/assets/iss.png?v=2');
}

export function loadSunImage(map) {
    return loadImageIntoMap(map, 'sun-icon', '/assets/sun.png?v=2');
}

export function loadMoonImages(map) {
    const phases = [
        'moon-new-moon',
        'moon-waxing-crescent',
        'moon-first-quarter',
        'moon-waxing-gibbous',
        'moon-full-moon',
        'moon-waning-gibbous',
        'moon-last-quarter',
        'moon-waning-crescent'
    ];
    return Promise.all(
        phases.map((phase) => loadImageIntoMap(map, phase, `/assets/moon_phases/${phase}.png?v=2`))
    );
}
