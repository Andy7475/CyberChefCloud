/**
 * The 3D model viewer shown in the output pane by the 3D model operations.
 *
 * Built as its own file (modules/Model3DViewer.js, see listEntryModules in Gruntfile.js), so
 * that three.js is only downloaded when a model is first shown. The HTML from presentModel in
 * src/core/lib/Model3D.mjs loads it and calls show().
 *
 * It only looks at the model: anything that changes it is an operation.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import {
    Box3, BufferGeometry, DirectionalLight, DoubleSide, GridHelper, Group, Line, LineBasicMaterial, LoadingManager,
    Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SphereGeometry,
    TextureLoader, Vector2, Vector3, WebGLRenderer
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** Directions to look from. The model has Z up and its front towards -Y, as in slicers. */
const VIEWS = {
    "3D": [1, -1.3, 0.9],
    "Top": [0, -0.0001, 1], // Not exactly along the up axis, where the camera's turn is undefined
    "Front": [0, -1, 0],
    "Right": [1, 0, 0],
};
const MEASURE_COLOUR = 0xd81b60;
const MODEL_COLOUR = 0x7f9db9;
/** How near a click must be to a corner, in screen pixels, to use the corner. */
const SNAP_PIXELS = 12;
/** How far the pointer may move, in screen pixels, for a press to count as a click. */
const CLICK_PIXELS = 5;

const CSS = `
#output-html { padding: 0; white-space: normal; }
#model3d-viewer { position: relative; width: 100%; min-height: 250px; overflow: hidden; font-family: var(--primary-font-family); font-size: 12px; }
#model3d-viewer canvas { display: block; outline: none; }
#model3d-viewer.measuring canvas { cursor: crosshair; }
.m3d-bar { position: absolute; top: 6px; left: 6px; right: 6px; display: flex; flex-wrap: wrap; gap: 4px; pointer-events: none; }
.m3d-bar button { pointer-events: auto; padding: 3px 9px; border: 1px solid var(--primary-border-colour); border-radius: 3px; background: var(--secondary-background-colour); color: var(--primary-font-colour); font: inherit; cursor: pointer; }
.m3d-bar button[aria-pressed="true"] { background: #d81b60; border-color: #d81b60; color: #fff; }
body.mobile .m3d-bar button { padding: 8px 12px; font-size: 14px; }
.m3d-status { position: absolute; bottom: 6px; left: 6px; max-width: calc(100% - 12px); padding: 3px 8px; border-radius: 3px; background: var(--secondary-background-colour); color: var(--primary-font-colour); pointer-events: none; }
.m3d-label { position: absolute; top: 0; left: 0; padding: 1px 6px; border-radius: 3px; background: #d81b60; color: #fff; font-weight: bold; white-space: nowrap; pointer-events: none; }
`;

let current = null;


/**
 * Formats a length.
 *
 * @param {number} v
 * @returns {string}
 */
function mm(v) {
    return Number(v.toFixed(2)).toString();
}


/**
 * One model on show.
 */
class Viewer {

    /**
     * Sets up the scene.
     *
     * @param {HTMLElement} container
     */
    constructor(container) {
        this.container = container;
        // The part of the output pane above the status bar
        this.pane = container.closest(".cm-scroller") || document.getElementById("output-text");
        this.points = [];
        this.measuring = false;
        this.wireframe = false;
        this.renderQueued = false;

        // See-through, so that the background follows the theme
        this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.scene = new Scene();

        // Soft light from all round shows metal and texture; the lamp gives faces different shades
        const pmrem = new PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.6;
        pmrem.dispose();

        this.camera = new PerspectiveCamera(35, 1, 0.1, 1000);
        this.camera.up.set(0, 0, 1);
        const lamp = new DirectionalLight(0xffffff, 1.6);
        lamp.position.set(-0.4, 0.6, 1);
        this.camera.add(lamp);
        this.scene.add(this.camera);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.addEventListener("change", () => this.render());

        this.markers = new Group();
        this.scene.add(this.markers);
    }

    /**
     * Loads the model and draws it.
     *
     * @param {Uint8Array} glb
     */
    async load(glb) {
        // A model file must not be able to make the page request a URL
        const manager = new LoadingManager();
        manager.setURLModifier(url => /^(blob|data):/.test(url) ? url : "data:,");
        const loader = new GLTFLoader(manager);
        // The default texture loader uses fetch, which the page's CSP does not allow for blobs
        loader.register(parser => {
            parser.textureLoader = new TextureLoader(manager);
            return { name: "CCC_image_textures" };
        });
        const gltf = await loader.parseAsync(glb.buffer, "");

        // glTF is in metres with Y up; show millimetres with Z up
        this.model = new Group();
        this.model.add(gltf.scene);
        this.model.scale.setScalar(1000);
        this.model.rotation.x = Math.PI / 2;
        this.scene.add(this.model);
        this.model.updateMatrixWorld(true);

        this.triangles = 0;
        this.model.traverse(object => {
            if (!object.isMesh) return;
            const { geometry } = object;
            this.triangles += (geometry.index || geometry.attributes.position).count / 3;
            const { meshes, primitives } = gltf.parser.associations.get(object) || {};
            const source = gltf.parser.json.meshes?.[meshes]?.primitives[primitives || 0];
            if (source && source.material === undefined) {
                object.material = new MeshStandardMaterial({
                    color: geometry.attributes.color ? 0xffffff : MODEL_COLOUR,
                    vertexColors: !!geometry.attributes.color,
                    flatShading: !geometry.attributes.normal,
                    metalness: 0,
                    roughness: 0.65
                });
            }
            object.material.side = DoubleSide; // So that holes and inside-out models can be seen
        });

        this.box = new Box3().setFromObject(this.model, true);
        this.size = this.box.getSize(new Vector3());
        this.centre = this.box.getCenter(new Vector3());
        this.addGrid();
        this.buildControls();
        this.fitToPane();
        this.look("3D");
        this.showStatus();
    }

    /**
     * Draws the print bed under the model, with squares of 1, 10, 100... mm.
     */
    addGrid() {
        const widest = Math.max(this.size.x, this.size.y, this.size.z / 2, 1e-6);
        this.gridStep = Math.pow(10, Math.floor(Math.log10(widest)));
        if (widest / this.gridStep < 3) this.gridStep /= 10;
        const squares = Math.ceil(widest * 0.8 / this.gridStep) * 2;
        const grid = new GridHelper(squares * this.gridStep, squares, 0x888888, 0x888888);
        grid.material.transparent = true;
        grid.material.opacity = 0.35;
        grid.rotation.x = Math.PI / 2;
        const snap = v => Math.round(v / this.gridStep) * this.gridStep;
        // Just below the model, so that the two do not flicker where they touch
        grid.position.set(snap(this.centre.x), snap(this.centre.y), this.box.min.z - this.size.length() * 0.001);
        this.scene.add(grid);
    }

    /**
     * Adds the canvas, the buttons and the text.
     */
    buildControls() {
        const style = document.createElement("style");
        style.textContent = CSS;
        const bar = document.createElement("div");
        bar.className = "m3d-bar";
        const button = (text, title, action, toggles) => {
            const el = document.createElement("button");
            el.type = "button";
            el.textContent = text;
            el.title = title;
            if (toggles) el.setAttribute("aria-pressed", "false");
            el.addEventListener("click", () => {
                const on = action();
                if (toggles) el.setAttribute("aria-pressed", String(on));
            });
            bar.appendChild(el);
        };
        button("3D", "Show the whole model from an angle", () => this.look("3D"));
        button("Top", "Look from above", () => this.look("Top"));
        button("Front", "Look from the front", () => this.look("Front"));
        button("Right", "Look from the right", () => this.look("Right"));
        button("Wireframe", "Show the triangles", () => this.toggleWireframe(), true);
        button("Measure", "Click two points on the model to get the distance between them", () => this.toggleMeasure(), true);

        this.status = document.createElement("div");
        this.status.className = "m3d-status";
        this.status.setAttribute("role", "status");
        this.label = document.createElement("div");
        this.label.className = "m3d-label";
        this.label.hidden = true;
        this.container.replaceChildren(style, this.renderer.domElement, this.label, bar, this.status);

        const canvas = this.renderer.domElement;
        let pressed = null;
        canvas.addEventListener("pointerdown", e => {
            pressed = e.isPrimary && e.button === 0 ? e : null;
        });
        canvas.addEventListener("pointerup", e => {
            if (this.measuring && pressed && Math.hypot(e.clientX - pressed.clientX, e.clientY - pressed.clientY) <= CLICK_PIXELS) this.pick(e);
            pressed = null;
        });

        this.resizeObserver = new ResizeObserver(() => {
            if (this.container.isConnected) this.fitToPane();
            else this.dispose();
        });
        this.resizeObserver.observe(this.pane);
    }

    /**
     * Matches the size of the output pane.
     */
    fitToPane() {
        const height = Math.max(250, this.pane.clientHeight - 2);
        this.container.style.height = `${height}px`;
        const width = this.container.clientWidth || this.pane.clientWidth;
        this.renderer.setSize(width, height);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.render();
    }

    /**
     * Looks at the whole model from one side.
     *
     * @param {string} view - A key of VIEWS
     */
    look(view) {
        const radius = Math.max(this.size.length() / 2, 1e-6);
        const halfAngle = this.camera.fov * Math.PI / 360;
        // The narrower side of the pane decides how far back the camera has to be
        const angle = Math.min(halfAngle, Math.atan(Math.tan(halfAngle) * this.camera.aspect));
        const distance = radius / Math.sin(angle) * 1.05;
        this.camera.near = distance / 1000;
        this.camera.far = distance * 100;
        this.camera.updateProjectionMatrix();
        this.camera.position.copy(this.centre).addScaledVector(new Vector3(...VIEWS[view]).normalize(), distance);
        this.controls.target.copy(this.centre);
        this.controls.maxDistance = distance * 20;
        this.controls.update();
        this.render();
    }

    /**
     * Shows or hides the triangle edges.
     *
     * @returns {boolean} Whether they are now shown
     */
    toggleWireframe() {
        this.wireframe = !this.wireframe;
        this.model.traverse(object => {
            if (object.isMesh) object.material.wireframe = this.wireframe;
        });
        this.render();
        return this.wireframe;
    }

    /**
     * Turns measuring on or off. Turning it off clears the measurement.
     *
     * @returns {boolean} Whether it is now on
     */
    toggleMeasure() {
        this.measuring = !this.measuring;
        this.container.classList.toggle("measuring", this.measuring);
        this.setPoints([]);
        return this.measuring;
    }

    /**
     * Uses the point of the model under the pointer as the next end of the measurement.
     *
     * @param {PointerEvent} e
     */
    pick(e) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        const raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2(x / rect.width * 2 - 1, 1 - y / rect.height * 2), this.camera);
        const hit = raycaster.intersectObject(this.model, true).find(h => h.face);
        if (!hit) return;

        // Use the nearest corner of the triangle that was hit, if the click was close to it
        let point = hit.point, nearest = SNAP_PIXELS;
        for (const index of [hit.face.a, hit.face.b, hit.face.c]) {
            const corner = hit.object.localToWorld(hit.object.getVertexPosition(index, new Vector3()));
            const [cx, cy] = this.toScreen(corner);
            const distance = Math.hypot(cx - x, cy - y);
            if (distance < nearest) {
                nearest = distance;
                point = corner;
            }
        }
        this.setPoints(this.points.length === 2 ? [point] : [...this.points, point]);
    }

    /**
     * Shows the ends of the measurement and the line between them.
     *
     * @param {Vector3[]} points
     */
    setPoints(points) {
        this.points = points;
        for (const object of [...this.markers.children]) {
            object.geometry.dispose();
            object.material.dispose();
            this.markers.remove(object);
        }
        // Drawn on top of the model, so that a point on the far side can still be seen
        const onTop = { color: MEASURE_COLOUR, depthTest: false, transparent: true };
        for (const point of points) {
            const marker = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial(onTop));
            marker.position.copy(point);
            marker.renderOrder = 2;
            this.markers.add(marker);
        }
        if (points.length === 2) {
            const line = new Line(new BufferGeometry().setFromPoints(points), new LineBasicMaterial(onTop));
            line.renderOrder = 1;
            this.markers.add(line);
        }
        this.showStatus();
        this.render();
    }

    /**
     * Updates the text under the model.
     */
    showStatus() {
        const { x, y, z } = this.size, [a, b] = this.points;
        const at = p => `X ${mm(p.x)}, Y ${mm(p.y)}, Z ${mm(p.z)}`;
        this.label.hidden = !b;
        if (b) {
            const d = b.clone().sub(a);
            this.label.textContent = `${mm(d.length())} mm`;
            this.status.textContent = `Distance ${mm(d.length())} mm (X ${mm(Math.abs(d.x))}, Y ${mm(Math.abs(d.y))}, Z ${mm(Math.abs(d.z))})`;
        } else if (a) {
            this.status.textContent = `First point: ${at(a)}. Click the second point.`;
        } else if (this.measuring) {
            this.status.textContent = "Click the first point on the model.";
        } else {
            this.status.textContent = `${mm(x)} × ${mm(y)} × ${mm(z)} mm (X × Y × Z) · ${this.triangles.toLocaleString()} triangles · grid ${mm(this.gridStep)} mm`;
        }
    }

    /**
     * Returns where a point of the model is on the canvas, in pixels.
     *
     * @param {Vector3} point
     * @returns {number[]}
     */
    toScreen(point) {
        const p = point.clone().project(this.camera), { clientWidth, clientHeight } = this.renderer.domElement;
        return [(p.x + 1) / 2 * clientWidth, (1 - p.y) / 2 * clientHeight];
    }

    /**
     * Draws the next frame. Frames are only drawn when something has changed.
     */
    render() {
        if (this.renderQueued || !this.model) return;
        this.renderQueued = true;
        requestAnimationFrame(() => {
            this.renderQueued = false;
            if (current !== this) return;
            if (!this.container.isConnected) return this.dispose();
            // Keep the points the same size on the screen
            for (const marker of this.markers.children) {
                if (marker.isMesh) marker.scale.setScalar(marker.position.distanceTo(this.camera.position) * 0.006);
            }
            this.renderer.render(this.scene, this.camera);
            if (this.points.length === 2) {
                const [x, y] = this.toScreen(this.points[0].clone().add(this.points[1]).divideScalar(2));
                this.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -160%)`;
            }
        });
    }

    /**
     * Frees the graphics memory. Browsers only allow a few WebGL views at a time.
     */
    dispose() {
        if (current === this) current = null;
        this.resizeObserver?.disconnect();
        this.controls.dispose();
        this.scene.traverse(object => {
            object.geometry?.dispose();
            for (const material of [object.material].flat()) {
                if (!material) continue;
                Object.values(material).forEach(value => value?.isTexture && value.dispose());
                material.dispose();
            }
        });
        this.scene.environment?.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
    }

}


/**
 * Shows the model held in an element's data-model attribute (a GLB file as Base64).
 *
 * @param {HTMLElement} container
 */
async function show(container) {
    current?.dispose();
    // A newer output can have replaced this one while the viewer was downloading
    if (!container?.isConnected) return;
    const glb = Uint8Array.from(atob(container.dataset.model), c => c.charCodeAt(0));
    delete container.dataset.model;
    let viewer;
    try {
        viewer = current = new Viewer(container);
    } catch (err) {
        container.textContent = "This browser could not start WebGL, which the 3D viewer needs. The model itself is not affected: use the save button to download it, or 'Analyse 3D Model' for its size.";
        return;
    }
    try {
        await viewer.load(glb);
        container.model3DViewer = viewer; // For the browser tests
    } catch (err) {
        viewer.dispose();
        container.textContent = `The 3D viewer could not show this model: ${err.message}`;
    }
}

window.Model3DViewer = { show };
