# Measuring on maps

`Show on map` and `GCloud Show on Map` (with either map provider) have three measuring tools in the top right corner of the map.

| Tool | Use | Shows |
| :--- | :--- | :--- |
| Distance | Click two or more points | Total length, length of the last part, and its bearing (clockwise from true north, at the start of that part) |
| Angle | Click the end of one line, the corner, then the end of the other line | Angle at the corner, 0° to 180° |
| Area | Click three or more corners | Area and perimeter. The last corner joins back to the first |

- Clicking a pin uses the exact position of the pin.
- `Undo` removes the last point and `Clear` removes them all. Clicking the tool that is in use turns measuring off and removes the measurement.
- Pin labels do not open while measuring.
- Results are in metric and imperial units. They are only shown on the map and are not part of the operation's output.

## Accuracy

Distances, angles and areas are for the WGS84 ellipsoid, the model of the Earth used by GPS. They ignore hills. Distances agree with GeographicLib to a millimetre, and areas to 0.01%. The `Haversine distance` operation treats the Earth as a sphere, so its results can differ by up to 0.5%. In practice, how exactly the points are clicked matters more than either.

Long lines follow the shortest route, so they look curved on the map. For points almost exactly on opposite sides of the Earth, a sphere is used instead.

## Design

| File | Contents |
| :--- | :--- |
| `src/core/lib/GeoMeasure.mjs` | The calculations and the formatting of the results |
| `src/web/MapMeasure.mjs` | The buttons, the points, and an adapter for each map provider (`leaflet` and `google`) |
| `src/core/lib/MapMeasureLoader.mjs` | The page script with which an operation adds the tools to its map |

The tools run on the page, not in the worker. Like the 3D model viewer, they are built as their own file, `modules/MapMeasure.js` (see `listEntryModules` in `Gruntfile.js`), and loaded when a map is first shown. If that file cannot be loaded, the map still works without the tools.

To add them to another operation that shows a map, put `${addMeasuringTools("leaflet(map, L)")}` in its page script after the map has been made.

## Tests

- `tests/node/tests/GeoMeasure.mjs`: the calculations.
- `tests/browser/MapMeasure.js`: the tools on OpenStreetMap maps (`npx nightwatch tests/browser/MapMeasure.js` with the dev server running).
- Google Maps needs an API key, so check it by hand: measure between two pins, click quickly twice (which must not zoom), turn measuring off, and click a pin to see its label.
