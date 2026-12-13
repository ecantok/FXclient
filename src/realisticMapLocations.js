import locationFiles from "./realisticMapFiles.cjs";

function normalizeMapName(name) {
    return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function prepareRegion(region) {
    if (!region || typeof region.name !== "string" || !Array.isArray(region.coordinates)) return null;

    const coordinates = region.coordinates.filter(point =>
        Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])
    );
    if (coordinates.length < 3) return null;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let area = 0;

    for (let index = 0; index < coordinates.length; index++) {
        const [x, y] = coordinates[index];
        const [nextX, nextY] = coordinates[(index + 1) % coordinates.length];
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        area += x * nextY - nextX * y;
    }

    return { name: region.name, coordinates, minX, maxX, minY, maxY, area: Math.abs(area) };
}

const locationsByMap = new Map();
for (const fileName of locationFiles.keys()) {
    if (/-test\d*\.json$/i.test(fileName)) continue;

    const mapName = normalizeMapName(fileName.slice(2, -5));
    const loaded = locationFiles(fileName);
    const regions = Array.isArray(loaded) ? loaded : loaded.default;
    if (!Array.isArray(regions)) continue;

    locationsByMap.set(mapName, regions.map(prepareRegion).filter(Boolean).sort((a, b) => a.area - b.area));
}

function containsPoint(region, x, y) {
    if (x < region.minX || x > region.maxX || y < region.minY || y > region.maxY) return false;

    let inside = false;
    const { coordinates } = region;
    for (let index = 0, previous = coordinates.length - 1; index < coordinates.length; previous = index++) {
        const [x1, y1] = coordinates[previous];
        const [x2, y2] = coordinates[index];
        const crossProduct = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
        if (crossProduct === 0 && x >= Math.min(x1, x2) && x <= Math.max(x1, x2)
            && y >= Math.min(y1, y2) && y <= Math.max(y1, y2)) return true;

        if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside;
    }
    return inside;
}

export function findRealisticMapLocation(mapName, x, y) {
    if (typeof mapName !== "string" || !Number.isFinite(x) || !Number.isFinite(y)) return null;

    const regions = locationsByMap.get(normalizeMapName(mapName));
    if (!regions) return null;

    for (const region of regions) {
        if (containsPoint(region, x, y)) return region.name;
    }
    return null;
}