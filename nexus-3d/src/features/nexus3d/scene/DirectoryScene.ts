import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { childEntries, isShared } from "../core/graph";
import { layoutGraph } from "../core/layout";
import type { Deck, Layout } from "../core/layout";
import { nodeName } from "../core/rules";
import type { CycleEvidence, FsGraph, StructureMode } from "../core/types";
import type { Theme } from "../state/store";
import { EdgeView } from "./EdgeView";
import type { EdgeTone } from "./EdgeView";
import { NodeView } from "./NodeView";
import { Kit } from "./objects";
import { PALETTES } from "./palette";

export interface SceneInput {
  readonly graph: FsGraph;
  readonly mode: StructureMode;
  readonly collapsed: readonly string[];
  readonly selectedId: string | null;
  readonly cwdId: string | null;
  /** Entries between the root and the selection, drawn brighter. */
  readonly pathEntryIds: readonly string[];
  readonly highlight: readonly string[] | null;
  readonly cycle: CycleEvidence | null;
}

export interface Insets {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

export interface SceneOptions {
  readonly theme: Theme;
  readonly still: boolean;
  /** Decorative scenes sway gently and ignore the mouse. */
  readonly ambient?: boolean;
  readonly labelClass: string;
  readonly fontFamily: string;
  readonly onSelect?: (nodeId: string) => void;
  readonly onOpen?: (nodeId: string) => void;
  readonly onDrop?: (nodeId: string, directoryId: string, asLink: boolean) => void;
}

interface DeckView {
  readonly group: THREE.Group;
  readonly slab: THREE.Group;
  readonly text: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly target: { position: THREE.Vector3; size: THREE.Vector3 };
  label: string;
  aspect: number;
  alive: boolean;
}

const DECK_HEIGHT = 0.42;
const ANGLE = { azimuth: -0.24, elevation: 0.5 };
const DRAG_THRESHOLD = 6;

export class DirectoryScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400);
  private readonly controls: OrbitControls | null;
  private readonly kit: Kit;
  private readonly environment: THREE.Texture;
  private readonly labels: HTMLDivElement;
  private readonly nodes = new Map<string, NodeView>();
  private readonly edges = new Map<string, EdgeView>();
  private readonly decks = new Map<number, DeckView>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly observers: { disconnect(): void }[] = [];
  private readonly abort = new AbortController();

  private layout: Layout | null = null;
  private input: SceneInput | null = null;
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private readonly look = new THREE.Vector3();
  private goal: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private userMoved = false;
  private frame = 0;
  private clock = 0;
  private lastTime = 0;
  private dirtyUntil = 0;
  private onScreen = true;
  private width = 1;
  private height = 1;
  private pixelRatio = Math.min(globalThis.devicePixelRatio || 1, 1.75);
  private slowFrames = 0;
  private pointer = { x: 0, y: 0 };
  private press: { view: NodeView; x: number; y: number; moved: boolean } | null = null;
  private dropView: NodeView | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: SceneOptions,
  ) {
    const palette = PALETTES[options.theme];
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    const canvas = this.renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;outline:none";
    this.labels = document.createElement("div");
    this.labels.setAttribute("aria-hidden", "true");
    this.labels.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    container.append(canvas, this.labels);

    this.kit = new Kit(palette, options.fontFamily);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = palette.environment;
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(-6, 14, 12);
    const rim = new THREE.DirectionalLight(palette.edgeShared, 1.4);
    rim.position.set(10, 4, -8);
    this.scene.add(key, rim);

    // Registered before OrbitControls so that pressing a node can pause it.
    if (!options.ambient) this.listen(canvas);
    this.controls = options.ambient ? null : new OrbitControls(this.camera, canvas);
    if (this.controls) {
      this.controls.enableDamping = !options.still;
      this.controls.dampingFactor = 0.09;
      this.controls.minDistance = 5;
      this.controls.maxDistance = 120;
      this.controls.maxPolarAngle = Math.PI * 0.52;
      this.controls.target = this.look;
      this.controls.addEventListener("start", () => {
        this.goal = null;
        this.userMoved = true;
      });
      this.controls.addEventListener("change", () => this.touch());
    } else if (!options.still) {
      window.addEventListener("pointermove", (event) => (this.pointer = { x: event.clientX / innerWidth - 0.5, y: event.clientY / innerHeight - 0.5 }), { signal: this.abort.signal, passive: true });
    }

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(container);
    const visible = new IntersectionObserver(([entry]) => {
      this.onScreen = entry.isIntersecting;
      this.touch();
    });
    visible.observe(container);
    this.observers.push(resize, visible);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  // Public controls --------------------------------------------------------------

  update(input: SceneInput): void {
    const previous = this.input;
    this.input = input;
    const layoutChanged = !previous || previous.graph !== input.graph || previous.mode !== input.mode || previous.collapsed !== input.collapsed;
    if (layoutChanged) this.layout = layoutGraph(input.graph, input.mode, new Set(input.collapsed));
    if (layoutChanged) this.syncDecks();
    this.syncNodes();
    this.syncEdges();
    const changedMode = !previous || previous.mode !== input.mode;
    const collapseChanged = previous && previous.collapsed !== input.collapsed && Math.abs(previous.collapsed.length - input.collapsed.length) > 1;
    if (changedMode || collapseChanged) this.fit(!previous);
    else if (layoutChanged && !this.userMoved) this.fit();
    if (input.highlight !== previous?.highlight && input.highlight?.length === 1 && this.userMoved) this.focus(input.highlight[0]);
    this.touch();
  }

  setInsets(insets: Insets): void {
    const same = (Object.keys(insets) as (keyof Insets)[]).every((side) => insets[side] === this.insets[side]);
    if (same) return;
    this.insets = insets;
    this.resize();
  }

  /** Frame the whole structure inside the area not covered by panels. */
  fit(instant = false): void {
    if (!this.layout) return;
    const { decks } = this.layout;
    const box = new THREE.Box3();
    for (const deck of decks) {
      box.expandByPoint(new THREE.Vector3(deck.x - deck.width / 2, deck.y - DECK_HEIGHT, deck.z - deck.depth / 2));
      box.expandByPoint(new THREE.Vector3(deck.x + deck.width / 2, deck.y + 1.5, deck.z + deck.depth / 2));
    }
    const direction = new THREE.Vector3(
      Math.sin(ANGLE.azimuth) * Math.cos(ANGLE.elevation),
      Math.sin(ANGLE.elevation),
      Math.cos(ANGLE.azimuth) * Math.cos(ANGLE.elevation),
    );
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right);
    const tanY = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const free = {
      x: Math.max(0.25, 1 - (this.insets.left + this.insets.right) / this.width),
      y: Math.max(0.25, 1 - (this.insets.top + this.insets.bottom) / this.height),
    };
    const limitX = tanY * (this.width / this.height) * free.x;
    const limitY = tanY * free.y;
    const corners: THREE.Vector3[] = [];
    for (const deck of decks)
      for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-DECK_HEIGHT, 1.45]) corners.push(new THREE.Vector3(deck.x + (x * deck.width) / 2, deck.y + y, deck.z + (z * deck.depth) / 2));
    const target = box.getCenter(new THREE.Vector3());
    let distance = 12;
    // Alternate between fitting the distance and centring what is on screen.
    for (let pass = 0; pass < 8; pass++) {
      distance = 15;
      for (const corner of corners) {
        const v = corner.clone().sub(target);
        const forward = v.dot(direction);
        distance = Math.max(distance, Math.abs(v.dot(right)) / limitX + forward, Math.abs(v.dot(up)) / limitY + forward);
      }
      const span = { l: Infinity, r: -Infinity, b: Infinity, t: -Infinity };
      for (const corner of corners) {
        const v = corner.clone().sub(target);
        const depth = distance - v.dot(direction);
        const x = v.dot(right) / depth;
        const y = v.dot(up) / depth;
        span.l = Math.min(span.l, x);
        span.r = Math.max(span.r, x);
        span.b = Math.min(span.b, y);
        span.t = Math.max(span.t, y);
      }
      target.addScaledVector(right, ((span.l + span.r) / 2) * distance).addScaledVector(up, ((span.b + span.t) / 2) * distance);
    }
    this.userMoved = false;
    this.flyTo(target.clone().addScaledVector(direction, distance * 1.05), target, instant);
  }

  focus(nodeId: string): void {
    const placement = this.layout?.placements.get(nodeId);
    if (!placement) return;
    const target = new THREE.Vector3(placement.x, placement.y + 0.6, placement.z);
    const offset = this.camera.position.clone().sub(this.look).setLength(Math.min(this.camera.position.distanceTo(this.look), 22));
    this.flyTo(target.clone().add(offset), target);
  }

  zoom(factor: number): void {
    const base = this.goal ?? { position: this.camera.position, target: this.look };
    const offset = base.position.clone().sub(base.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, 5, 120));
    this.userMoved = true;
    this.flyTo(base.target.clone().add(offset), base.target.clone());
  }

  rotate(angle: number): void {
    const base = this.goal ?? { position: this.camera.position, target: this.look };
    const offset = base.position.clone().sub(base.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    this.userMoved = true;
    this.flyTo(base.target.clone().add(offset), base.target.clone());
  }

  /** Choose what an ordinary left-drag (or one finger) does. */
  setDragMode(mode: "rotate" | "pan"): void {
    if (!this.controls) return;
    const pan = mode === "pan";
    this.controls.mouseButtons = { LEFT: pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: pan ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
    this.controls.touches = { ONE: pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    for (const observer of this.observers) observer.disconnect();
    this.controls?.dispose();
    for (const view of this.nodes.values()) view.dispose();
    for (const edge of this.edges.values()) edge.dispose();
    for (const deck of this.decks.values()) this.disposeDeck(deck);
    this.kit.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labels.remove();
  }

  // Building the scene from the filesystem -----------------------------------------

  private syncDecks(): void {
    const wanted = new Map<number, Deck>((this.layout?.decks ?? []).map((deck) => [deck.level, deck]));
    for (const [level, deck] of wanted) {
      let view = this.decks.get(level);
      if (!view) {
        const slab = new THREE.Group();
        slab.add(new THREE.Mesh(this.kit.box, this.kit.deckMaterial), new THREE.LineSegments(this.kit.boxEdges, this.kit.deckEdgeMaterial));
        const text = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
        const group = new THREE.Group();
        group.add(slab, text);
        view = { group, slab, text, target: { position: new THREE.Vector3(), size: new THREE.Vector3() }, label: "", aspect: 1, alive: true };
        group.position.set(deck.x, deck.y, deck.z);
        slab.scale.set(0.01, DECK_HEIGHT, 0.01);
        this.decks.set(level, view);
        this.scene.add(group);
      }
      view.alive = true;
      view.target.position.set(deck.x, deck.y, deck.z);
      view.target.size.set(deck.width, DECK_HEIGHT, deck.depth);
      if (view.label !== deck.label) {
        this.disposeText(view);
        const { material, aspect } = this.kit.shelfLabel(deck.label);
        view.text.material = material;
        view.aspect = aspect;
        view.label = deck.label;
      }
    }
    for (const [level, view] of this.decks) if (!wanted.has(level)) view.alive = false;
  }

  private syncNodes(): void {
    const { input, layout } = this;
    if (!input || !layout) return;
    const { graph, mode, collapsed, highlight, cycle } = input;
    const closed = new Set(collapsed);
    const found = new Set(highlight ?? []);
    const loop = new Set<string>(cycle ? [cycle.fromId, cycle.toId] : []);
    for (const entry of graph.entries) if (cycle?.entryIds.includes(entry.id)) loop.add(entry.childId);

    for (const [id, placement] of layout.placements) {
      const node = graph.nodes[id];
      let view = this.nodes.get(id);
      if (view && view.node.kind !== node.kind) {
        this.dropNode(id, view);
        view = undefined;
      }
      if (!view) {
        // New items grow out of their parent folder.
        const parent = layout.entries.find((entry) => entry.childId === id);
        const origin = parent ? this.nodes.get(parent.parentId)?.group.position : undefined;
        view = new NodeView(node, this.kit, origin?.clone() ?? new THREE.Vector3(placement.x, placement.y, placement.z), this.options.labelClass);
        this.nodes.set(id, view);
        this.scene.add(view.group);
        this.labels.append(view.label);
      }
      view.alive = true;
      view.target.set(placement.x, placement.y, placement.z);
      const children = childEntries(graph, id).length;
      const open = node.kind === "directory" && children > 0 && !closed.has(id);
      view.setLook({
        name: nodeName(graph, mode, id),
        open,
        hidden: open ? 0 : children,
        shared: isShared(graph, id),
        selected: id === input.selectedId,
        here: id === input.cwdId,
        found: found.has(id),
        dim: highlight !== null && highlight.length > 0 && !found.has(id),
        alert: loop.has(id),
        large: id === graph.rootId,
      });
    }
    for (const [id, view] of this.nodes) {
      if (layout.placements.has(id) || !view.alive) continue;
      // Hidden items fold back into the parent they came from.
      view.alive = false;
      const parent = [...this.edges.values()].find((edge) => edge.childId === id && layout.placements.has(edge.parentId));
      const home = parent && layout.placements.get(parent.parentId);
      if (home) view.target.set(home.x, home.y, home.z);
    }
  }

  private syncEdges(): void {
    const { input, layout } = this;
    if (!input || !layout) return;
    const { graph, cycle, highlight } = input;
    const path = new Set(input.pathEntryIds);
    const loop = new Set(cycle?.entryIds ?? []);
    const wanted = new Map<string, { parentId: string; childId: string; tone: EdgeTone }>();
    for (const entry of layout.entries) {
      const tone: EdgeTone = loop.has(entry.id) ? "alert" : path.has(entry.id) ? "path" : isShared(graph, entry.childId) ? "shared" : "normal";
      wanted.set(entry.id, { parentId: entry.parentId, childId: entry.childId, tone });
    }
    if (cycle && layout.placements.has(cycle.fromId) && layout.placements.has(cycle.toId) && cycle.fromId !== cycle.toId)
      wanted.set(`rejected:${cycle.fromId}:${cycle.toId}`, { parentId: cycle.fromId, childId: cycle.toId, tone: "rejected" });

    const dimmed = cycle !== null || (highlight !== null && highlight.length > 0);
    for (const [id, { parentId, childId, tone }] of wanted) {
      let edge = this.edges.get(id);
      // A moved entry keeps its id but joins a different pair of nodes.
      if (edge && (edge.parentId !== parentId || edge.childId !== childId)) {
        this.scene.remove(edge.group);
        edge.dispose();
        edge = undefined;
      }
      if (!edge) {
        edge = new EdgeView(parentId, childId, this.kit, PALETTES[this.options.theme]);
        this.edges.set(id, edge);
        this.scene.add(edge.group);
      }
      edge.alive = true;
      edge.setTone(tone, dimmed && (tone === "normal" || tone === "shared"));
    }
    for (const [id, edge] of this.edges) if (!wanted.has(id)) edge.alive = false;
  }

  // Frame loop -----------------------------------------------------------------------

  /** With reduced motion, frames are drawn only after something changes. */
  private touch(): void {
    this.dirtyUntil = performance.now() + 120;
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const elapsed = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    if (!this.onScreen || document.hidden) return;
    const { still } = this.options;
    if (still && performance.now() > this.dirtyUntil) return;
    if (!still) {
      this.clock += elapsed;
      this.adaptQuality(elapsed);
    }
    this.draw(still ? 1 : 1 - Math.exp(-elapsed * 6.5), still);
  };

  private draw(blend: number, still: boolean): void {
    if (this.goal) {
      this.camera.position.lerp(this.goal.position, blend * 0.75 + (still ? 0.25 : 0));
      this.look.lerp(this.goal.target, blend * 0.75 + (still ? 0.25 : 0));
      if (this.camera.position.distanceTo(this.goal.position) < 0.01) this.goal = null;
    }
    if (this.controls) this.controls.update();
    else this.aimAmbient(still);

    for (const view of this.decks.values()) this.updateDeck(view, blend);
    for (const [id, view] of this.nodes) if (!view.update(blend, this.clock, still)) this.dropNode(id, view);
    for (const [id, edge] of this.edges) {
      const from = this.nodes.get(edge.parentId);
      const to = this.nodes.get(edge.childId);
      if (!from || !to || !edge.update(from.group.position, to.group.position, blend, this.clock)) {
        this.scene.remove(edge.group);
        edge.dispose();
        this.edges.delete(id);
      }
    }
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  private aimAmbient(still: boolean): void {
    this.camera.lookAt(this.look);
    if (still) return;
    const offset = this.camera.position.clone().sub(this.look);
    const sway = Math.sin(this.clock * 0.25) * 0.09 + this.pointer.x * 0.16;
    const position = offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), sway).add(this.look);
    const resting = this.camera.position.clone();
    this.camera.position.copy(position);
    this.camera.position.y += this.pointer.y * 1.2;
    this.camera.lookAt(this.look);
    this.camera.updateMatrixWorld();
    // Rendering reads matrixWorld, so restore the resting position afterwards.
    queueMicrotask(() => this.camera.position.copy(resting));
  }

  private updateDeck(view: DeckView, blend: number): void {
    const { position, size } = view.target;
    if (!view.alive) size.set(0.01, DECK_HEIGHT, 0.01);
    view.group.position.lerp(position, blend);
    view.slab.scale.lerp(size, blend);
    view.slab.position.y = -DECK_HEIGHT / 2;
    const textHeight = 0.34;
    view.text.scale.set(textHeight * view.aspect, textHeight, 1);
    view.text.position.set(-view.slab.scale.x / 2 + 0.22 + (textHeight * view.aspect) / 2, -DECK_HEIGHT / 2, view.slab.scale.z / 2 + 0.012);
    view.group.visible = view.slab.scale.x > 0.2;
    view.text.visible = view.slab.scale.x > textHeight * view.aspect + 0.4;
  }

  /** Project labels to the screen, hiding any that would cover another. */
  private placeLabels(): void {
    const point = new THREE.Vector3();
    const taken: { l: number; r: number; t: number; b: number }[] = [];
    const rank = (view: NodeView) =>
      view.look?.selected || view.hovered ? 0 : view.look?.alert || view.look?.found ? 1 : view.look?.here ? 2 : view.node.kind === "directory" ? 3 : 4;
    const views = [...this.nodes.values()].sort((a, b) => rank(a) - rank(b));
    for (const view of views) if (view.labelWidth === 0) {
      view.labelWidth = view.label.offsetWidth;
      view.labelHeight = view.label.offsetHeight;
    }
    for (const view of views) {
      const { position, scale } = view.group;
      point.set(position.x, position.y + 0.02, position.z + 0.62).project(this.camera);
      const x = ((point.x + 1) / 2) * this.width;
      const y = ((1 - point.y) / 2) * this.height;
      const w = view.labelWidth / 2;
      const rect = { l: x - w, r: x + w, t: y, b: y + view.labelHeight };
      const hidden =
        !view.alive || scale.x < 0.6 || point.z > 1 || x < 0 || x > this.width ||
        taken.some((other) => rect.l < other.r && rect.r > other.l && rect.t < other.b && rect.b > other.t);
      view.label.style.opacity = hidden ? "0" : view.look?.dim ? "0.45" : "1";
      view.label.style.transform = `translate(${(x - w).toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (!hidden) taken.push(rect);
    }
  }

  /** Lower the resolution on machines that cannot keep up. */
  private adaptQuality(elapsed: number): void {
    this.slowFrames = elapsed > 0.04 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 45 && this.pixelRatio > 0.7) {
      this.pixelRatio = this.pixelRatio > 1 ? 1 : 0.7;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slowFrames = 0;
    }
  }

  private flyTo(position: THREE.Vector3, target: THREE.Vector3, instant = false): void {
    if (instant || this.options.still) {
      this.camera.position.copy(position);
      this.look.copy(target);
      this.goal = null;
    } else this.goal = { position, target };
    this.touch();
  }

  private resize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Shift the picture so its centre sits in the middle of the free area.
    this.camera.setViewOffset(width, height, (this.insets.right - this.insets.left) / 2, (this.insets.bottom - this.insets.top) / 2, width, height);
    this.camera.updateProjectionMatrix();
    if (!this.userMoved) this.fit(true);
    this.touch();
  }

  // Pointer input ----------------------------------------------------------------------

  private listen(canvas: HTMLCanvasElement): void {
    const { signal } = this.abort;
    canvas.addEventListener("pointerdown", (event) => {
      const view = this.pick(event);
      if (!view || event.button !== 0) return;
      this.press = { view, x: event.clientX, y: event.clientY, moved: false };
      if (event.pointerType === "mouse" && view.node.id !== this.input?.graph.rootId && this.controls) {
        this.controls.enabled = false;
        canvas.setPointerCapture(event.pointerId);
      }
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      const { press } = this;
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_THRESHOLD) press.moved = true;
      if (press?.moved && this.controls && !this.controls.enabled) this.drag(press.view, event);
      else if (!press) this.hover(this.pick(event));
    }, { signal });
    canvas.addEventListener("pointerup", (event) => this.release(event), { signal });
    canvas.addEventListener("pointercancel", () => this.release(null), { signal });
    canvas.addEventListener("pointerleave", () => this.hover(null), { signal });
    canvas.addEventListener("dblclick", (event) => {
      const view = this.pick(event);
      if (view?.node.kind === "directory") this.options.onOpen?.(view.node.id);
    }, { signal });
  }

  private aim(event: MouseEvent): void {
    const box = this.container.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera);
  }

  private pick(event: MouseEvent, ignore?: NodeView): NodeView | null {
    this.aim(event);
    const targets = [...this.nodes.values()].filter((view) => view.alive && view !== ignore).map((view) => view.hit);
    const [first] = this.raycaster.intersectObjects(targets, false);
    return first ? (this.nodes.get(first.object.userData.nodeId as string) ?? null) : null;
  }

  private hover(view: NodeView | null): void {
    for (const other of this.nodes.values()) other.hovered = other === view;
    this.renderer.domElement.style.cursor = view ? "pointer" : "grab";
    this.touch();
  }

  private drag(view: NodeView, event: PointerEvent): void {
    this.aim(event);
    const normal = this.camera.getWorldDirection(new THREE.Vector3());
    const home = this.layout?.placements.get(view.node.id);
    if (!home) return;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(home.x, home.y + 0.5, home.z));
    const at = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (at) view.target.set(at.x, at.y - 0.5, at.z).addScaledVector(normal, -1.2);
    view.dragging = true;
    const over = this.pick(event, view);
    this.setDrop(over?.node.kind === "directory" ? over : null);
    this.renderer.domElement.style.cursor = "grabbing";
    this.touch();
  }

  private setDrop(view: NodeView | null): void {
    if (this.dropView) this.dropView.dropTarget = false;
    this.dropView = view;
    if (view) view.dropTarget = true;
  }

  private release(event: PointerEvent | null): void {
    const { press, dropView } = this;
    this.press = null;
    if (this.controls) this.controls.enabled = true;
    if (!press) return;
    const { view } = press;
    const home = this.layout?.placements.get(view.node.id);
    view.dragging = false;
    if (home) view.target.set(home.x, home.y, home.z);
    this.setDrop(null);
    this.touch();
    if (!event) return;
    if (!press.moved) this.options.onSelect?.(view.node.id);
    else if (dropView) this.options.onDrop?.(view.node.id, dropView.node.id, event.shiftKey);
  }

  // Cleanup ---------------------------------------------------------------------------

  private dropNode(id: string, view: NodeView): void {
    this.scene.remove(view.group);
    view.dispose();
    this.nodes.delete(id);
  }

  private disposeText(view: DeckView): void {
    view.text.material.map?.dispose();
    view.text.material.dispose();
  }

  private disposeDeck(view: DeckView): void {
    this.disposeText(view);
    view.text.geometry.dispose();
  }
}
