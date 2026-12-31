/**
 * Tests for the calculations behind the measuring tools on the maps. The expected values are
 * from GeographicLib (pyproj.Geod on WGS84).
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import TestRegister from "../../lib/TestRegister.mjs";
import it from "../assertionHandler.mjs";
import assert from "assert";
import {
    cornerAngle, crossesItself, formatArea, formatLength, geodesicLine, geodesicPath, pathLength, polygonArea
} from "../../../src/core/lib/GeoMeasure.mjs";

const BIG_BEN = { lat: 51.50073, lng: -0.12463 };
const NELSONS_COLUMN = { lat: 51.50771, lng: -0.12797 };
const LONDON_EYE = { lat: 51.50330, lng: -0.11954 };
const LIBERTY = { lat: 40.6892, lng: -74.0445 };

/**
 * Checks that a value is within a fraction of the expected one.
 *
 * @param {number} actual
 * @param {number} expected
 * @param {number} fraction
 */
function near(actual, expected, fraction) {
    assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * fraction, `${actual} is not close to ${expected}`);
}

/**
 * Makes points from pairs of latitude and longitude.
 *
 * @param {number[][]} pairs
 * @returns {{lat: number, lng: number}[]}
 */
function points(pairs) {
    return pairs.map(([lat, lng]) => ({ lat, lng }));
}

TestRegister.addApiTests([
    it("GeoMeasure: distance and bearing", () => {
        const short = geodesicLine(BIG_BEN, NELSONS_COLUMN), long = geodesicLine(BIG_BEN, LIBERTY);
        near(short.distance, 810.468, 1e-6);
        near(short.bearing, 343.37412, 1e-6);
        near(long.distance, 5589854.338, 1e-8);
        near(long.bearing, 288.37617, 1e-6);
        near(pathLength([NELSONS_COLUMN, BIG_BEN, LONDON_EYE]), 810.468 + 454.615, 1e-6);
        assert.strictEqual(pathLength([BIG_BEN]), 0);
    }),

    it("GeoMeasure: distance across the antimeridian and to the other side of the Earth", () => {
        const [a, b, c, d] = points([[-17.8, 179.5], [-17.8, -179.5], [0, 0], [0.5, 179.7]]);
        near(geodesicLine(a, b).distance, 106023.602, 1e-8);
        // Leaflet gives longitudes past 180 when the map has been dragged round the world
        near(geodesicLine(a, { lat: -17.8, lng: 180.5 }).distance, 106023.602, 1e-8);
        near(geodesicLine(c, d).distance, 19944127.421, 1e-3);
    }),

    it("GeoMeasure: angle at a corner", () => {
        near(cornerAngle(NELSONS_COLUMN, BIG_BEN, LONDON_EYE), 67.65079, 1e-6);
        near(cornerAngle(LONDON_EYE, BIG_BEN, NELSONS_COLUMN), 67.65079, 1e-6);
        const [n, corner, e] = points([[1, 0], [0, 0], [0, 1]]);
        near(cornerAngle(n, corner, e), 90, 1e-6);
    }),

    it("GeoMeasure: area", () => {
        const triangle = [BIG_BEN, NELSONS_COLUMN, LONDON_EYE];
        near(polygonArea(triangle), 170387.24, 1e-4);
        near(polygonArea([...triangle].reverse()), 170387.24, 1e-4);
        near(polygonArea(points([[41, -111], [41, -104], [45, -104], [45, -111]])), 253464193158.6, 1e-4);
        near(polygonArea(points([[-17, 179.5], [-17, -179.5], [-18, -179.5], [-18, 179.5]])), 11753668508.5, 1e-4);
        near(polygonArea(points([[80, 0], [80, 90], [80, 180], [80, -90]])), 2507270031169.9, 1e-3); // Round the pole
    }),

    it("GeoMeasure: outlines that cross themselves", () => {
        assert.strictEqual(crossesItself(points([[0, 0], [0, 1], [1, 1], [1, 0]])), false);
        assert.strictEqual(crossesItself(points([[0, 0], [1, 1], [0, 1], [1, 0]])), true);
        assert.strictEqual(crossesItself(points([[0, 179], [0, -179], [1, -179], [1, 179]])), false);
        assert.strictEqual(crossesItself(points([[0, 0], [0, 1], [1, 1]])), false);
    }),

    it("GeoMeasure: long lines are curved, short ones are not", () => {
        assert.deepStrictEqual(geodesicPath([]), []);
        assert.deepStrictEqual(geodesicPath([BIG_BEN, LONDON_EYE]), [BIG_BEN, LONDON_EYE]);
        const path = geodesicPath([BIG_BEN, LIBERTY]);
        assert.ok(path.length > 50);
        assert.ok(Math.max(...path.map(p => p.lat)) > 52, "the shortest route to New York goes further north");
        near(pathLength(path), 5589854.338, 1e-4);
        near(geodesicPath(points([[-17.8, 179.5], [-17.8, -179.5]])).pop().lng, 180.5, 1e-9);
    }),

    it("GeoMeasure: formatting", () => {
        assert.strictEqual(formatLength(12.3456), "12.35 m (40.5 ft)");
        assert.strictEqual(formatLength(810.468), "810.5 m (2,659 ft)");
        assert.strictEqual(formatLength(5589854.338), "5,590 km (3,473 mi)");
        assert.strictEqual(formatArea(500), "500 m² (5,382 sq ft)");
        assert.strictEqual(formatArea(170387.24), "17.04 ha (42.1 acres)");
        assert.strictEqual(formatArea(11753668508.5), "11,754 km² (4,538 sq mi)");
    }),
]);
