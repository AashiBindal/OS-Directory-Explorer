import * as THREE from "three";
import type { ScenePalette } from "./palette";

/** Shared geometry, textures and materials for folders, files and decks. */

const rounded = (w: number, h: number, r: number): THREE.Shape => {
  const shape = new THREE.Shape();
  const x = w / 2;
  shape.moveTo(-x + r, 0);
  shape.lineTo(x - r, 0).quadraticCurveTo(x, 0, x, r);
  shape.lineTo(x, h - r).quadraticCurveTo(x, h, x - r, h);
  shape.lineTo(-x + r, h).quadraticCurveTo(-x, h, -x, h - r);
  shape.lineTo(-x, r).quadraticCurveTo(-x, 0, -x + r, 0);
  return shape;
};

/** Folder back: a rounded plate with the classic raised tab on the left. */
const tabbed = (): THREE.Shape => {
  const shape = new THREE.Shape();
  const r = 0.09;
  shape.moveTo(-0.75 + r, 0);
  shape.lineTo(0.75 - r, 0).quadraticCurveTo(0.75, 0, 0.75, r);
  shape.lineTo(0.75, 0.96 - r).quadraticCurveTo(0.75, 0.96, 0.75 - r, 0.96);
  shape.lineTo(0.02, 0.96).quadraticCurveTo(-0.06, 0.97, -0.11, 1.05);
  shape.quadraticCurveTo(-0.16, 1.13, -0.25, 1.13);
  shape.lineTo(-0.75 + r, 1.13).quadraticCurveTo(-0.75, 1.13, -0.75, 1.13 - r);
  shape.lineTo(-0.75, r).quadraticCurveTo(-0.75, 0, -0.75 + r, 0);
  return shape;
};

/** Document page with the top-right corner cut away. */
const page = (): THREE.Shape => {
  const shape = new THREE.Shape();
  const r = 0.07;
  shape.moveTo(-0.44 + r, 0);
  shape.lineTo(0.44 - r, 0).quadraticCurveTo(0.44, 0, 0.44, r);
  shape.lineTo(0.44, 0.86).lineTo(0.18, 1.12);
  shape.lineTo(-0.44 + r, 1.12).quadraticCurveTo(-0.44, 1.12, -0.44, 1.12 - r);
  shape.lineTo(-0.44, r).quadraticCurveTo(-0.44, 0, -0.44 + r, 0);
  return shape;
};

const extrude = (shape: THREE.Shape, depth: number, bevel: number) =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });

/** Flat shape whose UVs cover its bounding box, for the printed page face. */
const printable = (shape: THREE.Shape): THREE.BufferGeometry => {
  const geometry = new THREE.ShapeGeometry(shape, 6);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, (position.getX(i) - box.min.x) / (box.max.x - box.min.x), (position.getY(i) - box.min.y) / (box.max.y - box.min.y));
  return geometry;
};

export class Kit {
  readonly folderBack = extrude(tabbed(), 0.07, 0.025);
  readonly folderFront = extrude(rounded(1.5, 0.84, 0.09), 0.07, 0.025);
  readonly sheet = extrude(rounded(1.26, 0.86, 0.04), 0.012, 0.004);
  readonly page = extrude(page(), 0.06, 0.02);
  readonly pageFace = printable(page());
  readonly fold = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(0.18, 1.12).lineTo(0.18, 0.86).lineTo(0.44, 0.86).lineTo(0.18, 1.12);
    return new THREE.ShapeGeometry(shape);
  })();
  readonly box = new THREE.BoxGeometry(1, 1, 1);
  readonly boxEdges = new THREE.EdgesGeometry(this.box);
  readonly hit = new THREE.BoxGeometry(1.7, 1.75, 0.8).translate(0, 0.45, 0.1);
  readonly ring = new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2);
  readonly halo = new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2);
  readonly beam = new THREE.CylinderGeometry(0.62, 0.62, 4.6, 24, 1, true).translate(0, 2.3, 0);
  readonly cone = new THREE.ConeGeometry(0.1, 0.24, 16).rotateX(Math.PI);

  readonly folderBackMaterial: THREE.MeshPhysicalMaterial;
  readonly folderFrontMaterial: THREE.MeshPhysicalMaterial;
  readonly sharedBackMaterial: THREE.MeshPhysicalMaterial;
  readonly sharedFrontMaterial: THREE.MeshPhysicalMaterial;
  readonly sheetMaterial: THREE.MeshStandardMaterial;
  readonly fileMaterial: THREE.MeshPhysicalMaterial;
  readonly sharedFileMaterial: THREE.MeshPhysicalMaterial;
  readonly foldMaterial: THREE.MeshBasicMaterial;
  readonly deckMaterial: THREE.MeshPhysicalMaterial;
  readonly deckEdgeMaterial: THREE.LineBasicMaterial;
  readonly haloMaterial: THREE.MeshBasicMaterial;
  readonly sharedHaloMaterial: THREE.MeshBasicMaterial;
  readonly hereMaterial: THREE.MeshBasicMaterial;
  readonly dropMaterial: THREE.MeshBasicMaterial;
  readonly beamMaterial: THREE.MeshBasicMaterial;
  readonly hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

  private readonly haloTexture = radialTexture();
  private readonly beamTexture = fadeTexture();
  private readonly textures = new Map<string, { texture: THREE.CanvasTexture; material: THREE.MeshStandardMaterial }>();

  constructor(
    private readonly palette: ScenePalette,
    private readonly fontFamily: string,
  ) {
    const glossy = (color: string, emissive: number) =>
      new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: emissive, metalness: 0.1, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, envMapIntensity: 0.7 });
    const glow = palette.additive ? 0.28 : 0.06;
    this.folderBackMaterial = glossy(palette.folderBack, glow);
    this.folderFrontMaterial = glossy(palette.folderFront, glow);
    this.sharedBackMaterial = glossy(palette.sharedBack, glow);
    this.sharedFrontMaterial = glossy(palette.sharedFront, glow);
    this.sheetMaterial = new THREE.MeshStandardMaterial({ color: palette.paper, emissive: palette.paper, emissiveIntensity: palette.additive ? 0.35 : 0.1, roughness: 0.8 });
    this.fileMaterial = glossy(palette.file, glow * 0.5);
    this.sharedFileMaterial = glossy(palette.sharedFile, glow * 0.7);
    this.foldMaterial = new THREE.MeshBasicMaterial({ color: palette.folderFront });
    this.deckMaterial = new THREE.MeshPhysicalMaterial({ color: palette.deck, transparent: true, opacity: palette.deckOpacity, roughness: 0.6, metalness: 0, envMapIntensity: 0.5, emissive: palette.deck, emissiveIntensity: 0.5, depthWrite: false });
    this.deckEdgeMaterial = new THREE.LineBasicMaterial({ color: palette.deckEdge, transparent: true, opacity: 0.65 });
    const blending = palette.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    const flat = (color: string, opacity: number, map?: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ color, opacity, ...(map && { map }), transparent: true, depthWrite: false, blending, side: THREE.DoubleSide });
    this.haloMaterial = flat(palette.additive ? "#2f6bff" : "#5b78d8", palette.additive ? 0.5 : 0.35, this.haloTexture);
    this.sharedHaloMaterial = flat(palette.additive ? "#8a3dff" : "#8a55e0", palette.additive ? 0.6 : 0.4, this.haloTexture);
    this.hereMaterial = flat(palette.here, 0.9);
    this.dropMaterial = flat(palette.edgeShared, 0.9);
    this.beamMaterial = flat(palette.here, palette.additive ? 0.5 : 0.45, this.beamTexture);
  }

  /** Printed page face carrying the file extension. Cached per extension. */
  pageMaterial(extension: string, shared: boolean): THREE.MeshStandardMaterial {
    const key = `${extension}|${shared}`;
    const cached = this.textures.get(key);
    if (cached) return cached.material;
    const [canvas, c] = makeCanvas(176, 224);
    const paper = shared ? this.palette.sharedFile : this.palette.file;
    c.fillStyle = paper;
    c.fillRect(0, 0, 176, 224);
    c.fillStyle = this.palette.fileInk;
    c.globalAlpha = 0.22;
    for (const [y, w] of [[34, 70], [56, 84], [78, 118], [100, 96]]) c.fillRect(24, y, w, 9);
    c.globalAlpha = 1;
    c.font = `700 ${extension.length > 4 ? 34 : 46}px ${this.fontFamily}`;
    c.textBaseline = "alphabetic";
    c.fillText((extension || "file").toUpperCase(), 22, 196, 136);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: "#ffffff", emissiveIntensity: this.palette.additive ? 0.3 : 0.1, roughness: 0.6 });
    this.textures.set(key, { texture, material });
    return material;
  }

  /** Text on the front edge of a deck, like a label on a shelf. */
  shelfLabel(text: string): { material: THREE.MeshBasicMaterial; aspect: number } {
    const font = `600 60px ${this.fontFamily}`;
    const [, measure] = makeCanvas(8, 8);
    measure.font = font;
    const width = Math.ceil(measure.measureText(text).width) + 8;
    const [canvas, c] = makeCanvas(width, 80);
    c.font = font;
    c.fillStyle = this.palette.deckText;
    c.textBaseline = "middle";
    c.fillText(text, 2, 42);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return { material: new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }), aspect: width / 80 };
  }

  dispose(): void {
    for (const value of Object.values(this)) if (value instanceof THREE.BufferGeometry || value instanceof THREE.Material || value instanceof THREE.Texture) value.dispose();
    for (const { texture, material } of this.textures.values()) {
      texture.dispose();
      material.dispose();
    }
  }
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is unavailable");
  return [canvas, context];
}

function radialTexture(): THREE.CanvasTexture {
  const [canvas, c] = makeCanvas(128, 128);
  const gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.35)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function fadeTexture(): THREE.CanvasTexture {
  const [canvas, c] = makeCanvas(4, 128);
  const gradient = c.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(1, "rgba(255,255,255,0.75)");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(canvas);
}
