/**
 * Adds the measuring tools to a map in the output pane. The tools themselves run on the page
 * (src/web/MapMeasure.mjs) and are only downloaded when a map is first shown.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

/**
 * Returns page script that adds the measuring tools to a map. If they cannot be loaded, the map
 * still works without them.
 *
 * @param {string} call - What to call on window.MapMeasure once it is loaded, for example
 *     "leaflet(map, L)". It can use the variables that are in scope where the script is placed.
 * @returns {string}
 */
export function addMeasuringTools(call) {
    return `(function () {
        function add() { window.MapMeasure.${call}; }
        if (window.MapMeasure) return add();
        var script = document.createElement("script");
        script.src = "modules/MapMeasure.js?v=" + encodeURIComponent(window.compileTime);
        script.onload = add;
        document.body.appendChild(script);
    })();`;
}
