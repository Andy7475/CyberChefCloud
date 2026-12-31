/**
 * Distances, angles and areas on the Earth, for the measuring tools on the maps
 * (src/web/MapMeasure.mjs). Points are {lat, lng} in decimal degrees.
 *
 * Everything is worked out on the WGS84 ellipsoid, the model of the Earth used by GPS. Treating
 * the Earth as a sphere instead, as the `Haversine distance` operation does, can be 0.5% out.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import geodesy from "geodesy";

const LatLon = geodesy.LatLonEllipsoidal;

const RAD = Math.PI / 180;
/** Radius of the sphere with the same surface area as the WGS84 ellipsoid, in metres. */
const AUTHALIC_RADIUS = 6371007.181;
/** Eccentricity of the WGS84 ellipsoid. */
const E = 0.0818191908426;
/** The longest line, in metres, that is drawn without points in between. */
const PATH_STEP = 50000;


/**
 * Returns the shortest turn from one longitude to another, from -180 to 180.
 *
 * @param {number} from
 * @param {number} to
 * @returns {number}
 */
function lngDifference(from, to) {
    const d = (to - from) % 360;
    return d > 180 ? d - 360 : d < -180 ? d + 360 : d;
}


/**
 * Returns the length of the shortest line between two points, and its direction at the start.
 *
 * @param {{lat: number, lng: number}} a
 * @param {{lat: number, lng: number}} b
 * @returns {{distance: number, bearing: number}} In metres, and degrees clockwise from north
 */
export function geodesicLine(a, b) {
    const dLng = lngDifference(a.lng, b.lng);
    try {
        const line = new LatLon(a.lat, 0).inverse(new LatLon(b.lat, dLng));
        return { distance: line.distance, bearing: line.initialBearing };
    } catch (err) {
        // The method above fails for points almost exactly opposite each other. Use a sphere.
        const lat1 = a.lat * RAD, lat2 = b.lat * RAD, l = dLng * RAD;
        const y = Math.sin(l) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(l);
        const z = Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(l);
        return {
            distance: AUTHALIC_RADIUS * Math.atan2(Math.hypot(x, y), z),
            bearing: (Math.atan2(y, x) / RAD + 360) % 360
        };
    }
}


/**
 * Returns the length of a line through several points, in metres.
 *
 * @param {{lat: number, lng: number}[]} points
 * @returns {number}
 */
export function pathLength(points) {
    return points.slice(1).reduce((sum, point, i) => sum + geodesicLine(points[i], point).distance, 0);
}


/**
 * Returns the angle at a corner, from 0 to 180 degrees.
 *
 * @param {{lat: number, lng: number}} a - The end of one side
 * @param {{lat: number, lng: number}} corner
 * @param {{lat: number, lng: number}} b - The end of the other side
 * @returns {number}
 */
export function cornerAngle(a, corner, b) {
    return Math.abs(lngDifference(geodesicLine(corner, a).bearing, geodesicLine(corner, b).bearing));
}


/**
 * Returns the area inside an outline, in square metres. The last point joins back to the first.
 *
 * Each point is moved to the latitude that keeps areas the same on a sphere (the authalic
 * latitude), and the area is then worked out on that sphere.
 *
 * @param {{lat: number, lng: number}[]} points
 * @returns {number}
 */
export function polygonArea(points) {
    const q = sin => (1 - E * E) * (sin / (1 - E * E * sin * sin) + Math.atanh(E * sin) / E);
    const halfTans = points.map(({ lat }) => {
        const sin = Math.max(-1, Math.min(1, q(Math.sin(lat * RAD)) / q(1)));
        return Math.tan(Math.asin(sin) / 2);
    });
    let excess = 0, turn = 0;
    points.forEach((point, i) => {
        const j = (i + 1) % points.length;
        const dLng = lngDifference(point.lng, points[j].lng), t1 = halfTans[i], t2 = halfTans[j];
        // The area between this side and the equator
        excess += 2 * Math.atan2(Math.tan(dLng * RAD / 2) * (t1 + t2), 1 + t1 * t2);
        turn += dLng;
    });
    excess = Math.abs(excess);
    // An outline that goes round a pole: so far this is the area between it and the equator
    if (Math.abs(turn) > 180) excess = 2 * Math.PI - excess;
    return excess * AUTHALIC_RADIUS * AUTHALIC_RADIUS;
}


/**
 * Returns whether any two sides of an outline cross each other, in which case it has no
 * meaningful area. The last point joins back to the first.
 *
 * @param {{lat: number, lng: number}[]} points
 * @returns {boolean}
 */
export function crossesItself(points) {
    // Longitudes that do not jump at the antimeridian
    let lng = points.length ? points[0].lng : 0;
    const flat = points.map(point => {
        lng += lngDifference(lng, point.lng);
        return [lng, point.lat];
    });
    const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const n = flat.length;
    for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue; // These two share the first point
            const a = flat[i], b = flat[i + 1], c = flat[j], d = flat[(j + 1) % n];
            if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
        }
    }
    return false;
}


/**
 * Adds points to a line so that long sides are drawn along the shortest route, which is curved
 * on a flat map. Longitudes run on past 180 rather than jumping to -180.
 *
 * @param {{lat: number, lng: number}[]} points
 * @returns {{lat: number, lng: number}[]}
 */
export function geodesicPath(points) {
    const path = points.slice(0, 1).map(({ lat, lng }) => ({ lat, lng }));
    const add = (lat, lng) => {
        const last = path[path.length - 1].lng;
        path.push({ lat, lng: last + lngDifference(last, lng) });
    };
    const vector = ({ lat, lng }) => [
        Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)
    ];
    points.slice(1).forEach((b, i) => {
        const a = points[i], u = vector(a), v = vector(b);
        const steps = Math.min(100, Math.ceil(geodesicLine(a, b).distance / PATH_STEP));
        const angle = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
        for (let step = 1; step < steps; step++) {
            const [x, y, z] = u.map((c, k) =>
                c * Math.sin(angle * (1 - step / steps)) + v[k] * Math.sin(angle * step / steps));
            add(Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD);
        }
        add(b.lat, b.lng);
    });
    return path;
}


/**
 * Formats a number with four significant figures, but never rounds off whole units.
 *
 * @param {number} v
 * @returns {string}
 */
function figures(v) {
    return (v >= 1000 ? Math.round(v) : Number(v.toPrecision(4))).toLocaleString("en-GB", { maximumFractionDigits: 3 });
}


/**
 * Formats a length in metric and imperial units.
 *
 * @param {number} metres
 * @returns {string}
 */
export function formatLength(metres) {
    return metres < 1000 ?
        `${figures(metres)} m (${figures(metres / 0.3048)} ft)` :
        `${figures(metres / 1000)} km (${figures(metres / 1609.344)} mi)`;
}


/**
 * Formats an area in metric and imperial units.
 *
 * @param {number} m2 - Square metres
 * @returns {string}
 */
export function formatArea(m2) {
    if (m2 < 1e4) return `${figures(m2)} m² (${figures(m2 / 0.09290304)} sq ft)`;
    if (m2 < 1e6) return `${figures(m2 / 1e4)} ha (${figures(m2 / 4046.8564224)} acres)`;
    return `${figures(m2 / 1e6)} km² (${figures(m2 / 2589988.110336)} sq mi)`;
}
