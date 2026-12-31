/**
 * Measuring tools (distance, angle and area) for the maps shown in the output pane by the
 * `Show on map` and `GCloud Show on Map` operations.
 *
 * Built as its own file (modules/MapMeasure.js, see listEntryModules in Gruntfile.js), and
 * loaded by the script from src/core/lib/MapMeasureLoader.mjs. The calculations are in
 * src/core/lib/GeoMeasure.mjs.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import {
    cornerAngle, crossesItself, formatArea, formatLength, geodesicLine, geodesicPath, pathLength, polygonArea
} from "../core/lib/GeoMeasure.mjs";

const COLOUR = "#d81b60";
/** The size of the pins of both map providers, in screen pixels. Their tip is at the bottom. */
const PIN = { width: 26, height: 42 };
/** A click this near the last point, in screen pixels, is ignored, so that a double click adds one point. */
const SAME_POINT_PIXELS = 4;

const CSS = `
.map-measure { max-width: 320px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; font-family: var(--primary-font-family); font-size: 12px; line-height: 1.4; }
.map-measure-bar { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
.map-measure button { padding: 3px 9px; border: 1px solid var(--primary-border-colour); border-radius: 3px; background: var(--secondary-background-colour); color: var(--primary-font-colour); font: inherit; cursor: pointer; }
.map-measure button[aria-pressed="true"] { background: ${COLOUR}; border-color: ${COLOUR}; color: #fff; }
.map-measure button:disabled { opacity: 0.6; cursor: default; }
.map-measure [hidden] { display: none; }
.map-measure-status { padding: 3px 8px; border-radius: 3px; background: var(--secondary-background-colour); color: var(--primary-font-colour); user-select: text; cursor: text; }
.map-measure-status strong { display: block; font-size: 14px; }
body.mobile .map-measure button { padding: 8px; font-size: 14px; }
.leaflet-container.map-measuring { cursor: crosshair; }
.map-measuring .leaflet-marker-icon.leaflet-interactive { pointer-events: none; }
`;

/** What each tool is for, and what it shows for the points clicked so far: [result, details]. */
const TOOLS = {
    Distance: {
        title: "Measure the distance along a line of two or more points",
        describe(points) {
            if (!points.length) return ["", "Click the first point. Click a pin to use its exact position."];
            if (points.length === 1) return ["", "Click the next point."];
            const leg = geodesicLine(...points.slice(-2)), bearing = `bearing ${leg.bearing.toFixed(1)}°`;
            return [
                formatLength(pathLength(points)),
                points.length === 2 ? `Distance, ${bearing}` : `Distance. Last part: ${formatLength(leg.distance)}, ${bearing}`
            ];
        }
    },
    Angle: {
        title: "Measure the angle between two lines",
        maxPoints: 3,
        describe(points) {
            if (points.length < 3) return ["", [
                "Click the end of the first line.",
                "Click the corner, where the two lines meet.",
                "Click the end of the second line."
            ][points.length]];
            return [`${cornerAngle(...points).toFixed(1)}°`, "Angle at the corner"];
        }
    },
    Area: {
        title: "Measure the area inside three or more points",
        closed: true,
        describe(points) {
            if (!points.length) return ["", "Click the first corner of the area. Click a pin to use its exact position."];
            if (points.length < 3) return ["", "Click the next corner."];
            if (crossesItself(points)) return ["", "The outline crosses itself, so it has no area. Undo the last point."];
            return [formatArea(polygonArea(points)), `Area. Perimeter: ${formatLength(pathLength([...points, points[0]]))}`];
        }
    }
};


/**
 * The buttons, the text and the points of the measurement on one map.
 */
class MapMeasure {

    /**
     * Adds the buttons to the map.
     *
     * @param {Object} map - How to use this map provider. See leaflet() and google() below.
     */
    constructor(map) {
        this.map = map;
        this.tool = null;
        this.points = [];

        const el = document.createElement("div");
        el.className = "map-measure";
        const style = document.createElement("style");
        style.textContent = CSS;
        const bar = document.createElement("div");
        bar.className = "map-measure-bar";
        const button = (text, title, action) => {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = text;
            b.title = title;
            b.addEventListener("click", action);
            bar.appendChild(b);
            return b;
        };
        this.toolButtons = Object.keys(TOOLS).map(name => button(name, TOOLS[name].title, () => this.choose(name)));
        this.editButtons = [
            button("Undo", "Remove the last point", () => this.setPoints(this.points.slice(0, -1))),
            button("Clear", "Remove all the points and start again", () => this.setPoints([]))
        ];
        this.status = document.createElement("div");
        this.status.className = "map-measure-status";
        this.status.setAttribute("role", "status");
        el.append(style, bar, this.status);

        map.addPanel(el);
        this.choose(null);
    }

    /**
     * Starts measuring with a tool. Choosing the tool that is in use turns measuring off.
     *
     * @param {string} name - A key of TOOLS
     */
    choose(name) {
        this.tool = name === this.tool ? null : name;
        this.toolButtons.forEach(b => b.setAttribute("aria-pressed", String(b.textContent === this.tool)));
        this.map.setMeasuring(this.tool !== null);
        this.setPoints([]);
    }

    /**
     * Adds the place that was clicked to the measurement.
     *
     * @param {{lat: number, lng: number}} clicked
     */
    click(clicked) {
        if (!this.tool) return;
        const point = this.pinAt(clicked) || clicked;
        const last = this.points[this.points.length - 1];
        if (last) {
            const [x, y] = this.map.pixelsBetween(last, point);
            if (Math.hypot(x, y) < SAME_POINT_PIXELS) return;
        }
        const full = this.points.length === TOOLS[this.tool].maxPoints;
        this.setPoints(full ? [point] : [...this.points, point]);
    }

    /**
     * Returns the position of the pin that was clicked, if any.
     *
     * @param {{lat: number, lng: number}} clicked
     * @returns {{lat: number, lng: number}|undefined}
     */
    pinAt(clicked) {
        let found, nearest = Infinity;
        for (const pin of this.map.pins()) {
            const [x, y] = this.map.pixelsBetween(pin, clicked);
            if (Math.abs(x) > PIN.width / 2 || y > SAME_POINT_PIXELS || y < -PIN.height) continue;
            const distance = Math.hypot(x, y + PIN.height / 2);
            if (distance < nearest) {
                nearest = distance;
                found = pin;
            }
        }
        return found;
    }

    /**
     * Shows a measurement.
     *
     * @param {{lat: number, lng: number}[]} points
     */
    setPoints(points) {
        this.points = points;
        const tool = TOOLS[this.tool], closed = !!tool?.closed && points.length > 2;
        this.map.draw(points, geodesicPath(closed ? [...points, points[0]] : points), closed);
        for (const b of this.editButtons) {
            b.hidden = !tool;
            b.disabled = !points.length;
        }
        this.status.hidden = !tool;
        if (!tool) return;
        const [result, details] = tool.describe(points);
        const strong = document.createElement("strong");
        strong.textContent = result;
        this.status.replaceChildren(...(result ? [strong] : []), details);
    }
}


/**
 * Adds the measuring tools to a Leaflet map.
 *
 * @param {Object} map
 * @param {Object} L - Leaflet
 */
function leaflet(map, L) {
    const drawing = L.layerGroup().addTo(map);
    const style = { color: COLOUR, weight: 3, interactive: false };
    const measure = new MapMeasure({
        addPanel(el) {
            const control = L.control({ position: "topright" });
            control.onAdd = () => {
                L.DomEvent.disableClickPropagation(el).disableScrollPropagation(el);
                return el;
            };
            control.addTo(map);
        },
        setMeasuring(on) {
            map.getContainer().classList.toggle("map-measuring", on);
            map.doubleClickZoom[on ? "disable" : "enable"]();
            if (on) map.closePopup();
        },
        pins() {
            const pins = [];
            map.eachLayer(layer => {
                if (layer instanceof L.Marker) pins.push(layer.getLatLng());
            });
            return pins;
        },
        pixelsBetween(a, b) {
            const d = map.latLngToContainerPoint(b).subtract(map.latLngToContainerPoint(a));
            return [d.x, d.y];
        },
        draw(points, path, closed) {
            drawing.clearLayers();
            drawing.addLayer(closed ? L.polygon(path, style) : L.polyline(path, style));
            points.forEach(point => drawing.addLayer(
                L.circleMarker(point, { ...style, radius: 5, weight: 2, fillColor: "#fff", fillOpacity: 1 })));
        }
    });
    map.on("click", e => measure.click({ lat: e.latlng.lat, lng: e.latlng.lng }));
}


/**
 * Adds the measuring tools to a Google map.
 *
 * @param {Object} map
 * @param {Object[]} markers - The pins on the map
 * @param {Object} infoWindow - The box that opens when a pin is clicked
 */
function google(map, markers, infoWindow) {
    const maps = window.google.maps;
    let drawing = [];
    const measure = new MapMeasure({
        addPanel(el) {
            el.style.margin = "10px";
            map.controls[maps.ControlPosition.RIGHT_TOP].push(el);
        },
        setMeasuring(on) {
            map.setOptions({ disableDoubleClickZoom: on, clickableIcons: !on, draggableCursor: on ? "crosshair" : null });
            markers.forEach(marker => marker.setClickable(!on));
            if (on) infoWindow.close();
        },
        pins() {
            return markers.map(marker => marker.getPosition().toJSON());
        },
        pixelsBetween(a, b) {
            const projection = map.getProjection(), scale = Math.pow(2, map.getZoom());
            const p = projection.fromLatLngToPoint(new maps.LatLng(a)), q = projection.fromLatLngToPoint(new maps.LatLng(b));
            const x = q.x - p.x; // The world is 256 wide, and goes round
            return [(x - 256 * Math.round(x / 256)) * scale, (q.y - p.y) * scale];
        },
        draw(points, path, closed) {
            drawing.forEach(shape => shape.setMap(null));
            const style = { map, clickable: false, strokeColor: COLOUR, strokeWeight: 3 };
            drawing = points.map(position => new maps.Marker({
                map, position, clickable: false, zIndex: 1e6,
                icon: { path: maps.SymbolPath.CIRCLE, scale: 5, strokeColor: COLOUR, strokeWeight: 2, fillColor: "#fff", fillOpacity: 1 }
            }));
            drawing.push(closed ?
                new maps.Polygon({ ...style, paths: path, fillColor: COLOUR, fillOpacity: 0.2 }) :
                new maps.Polyline({ ...style, path }));
        }
    });
    map.addListener("click", e => measure.click(e.latLng.toJSON()));
}


window.MapMeasure = { leaflet, google };
