import * as THREE from "three";
import { extensionOf } from "../core/format";
import type { FsNode } from "../core/types";
import type { Kit } from "./objects";

export interface NodeLook {
  readonly name: string;
  readonly open: boolean;
  readonly hidden: number;
  readonly shared: boolean;
  readonly selected: boolean;
  readonly here: boolean;
  readonly found: boolean;
  readonly dim: boolean;
  readonly alert: boolean;
  readonly large: boolean;
}

/** One folder or file. It eases toward its target position, size and pose. */
export class NodeView {
  readonly group = new THREE.Group();
  readonly target = new THREE.Vector3();
  readonly hit: THREE.Mesh;
  readonly label: HTMLDivElement;
  alive = true;
  hovered = false;
  dropTarget = false;
  dragging = false;
  look: NodeLook | null = null;
  labelWidth = 0;
  labelHeight = 0;

  private readonly body = new THREE.Group();
  private readonly halo: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private flap: THREE.Mesh | null = null;
  private sheet: THREE.Mesh | null = null;
  private scale = 0.001;
  private openness = 0;
  private lift = 0;
  private turn = 0;
  private readonly phase: number;

  constructor(
    readonly node: FsNode,
    private readonly kit: Kit,
    start: THREE.Vector3,
    labelClass: string,
  ) {
    this.phase = [...node.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 7;
    this.group.position.copy(start);
    this.target.copy(start);
    this.hit = new THREE.Mesh(kit.hit, kit.hitMaterial);
    this.hit.userData.nodeId = node.id;
    this.halo = new THREE.Mesh(kit.halo, kit.haloMaterial);
    this.halo.position.y = 0.03;
    this.ring = new THREE.Mesh(kit.ring, kit.hereMaterial);
    this.ring.position.y = 0.05;
    this.beam = new THREE.Mesh(kit.beam, kit.beamMaterial);
    this.group.add(this.body, this.hit, this.halo, this.ring, this.beam);
    this.label = document.createElement("div");
    this.label.className = labelClass;
  }

  setLook(look: NodeLook): void {
    const previous = this.look;
    this.look = look;
    if (!previous || previous.shared !== look.shared || extensionOf(previous.name) !== extensionOf(look.name)) this.build(look);
    if (!previous || previous.name !== look.name || previous.hidden !== look.hidden) {
      this.label.textContent = look.name.length > 20 ? `${look.name.slice(0, 18)}…` : look.name;
      if (look.hidden > 0) {
        const count = document.createElement("span");
        count.textContent = `+${look.hidden}`;
        this.label.append(" ", count);
      }
      this.labelWidth = 0;
    }
    this.label.dataset.tone = look.alert ? "alert" : look.selected ? "selected" : look.shared ? "shared" : "normal";
    this.label.dataset.kind = this.node.kind;
  }

  private build(look: NodeLook): void {
    const { kit } = this;
    this.body.clear();
    if (this.node.kind === "directory") {
      const back = new THREE.Mesh(kit.folderBack, look.shared ? kit.sharedBackMaterial : kit.folderBackMaterial);
      back.position.z = -0.14;
      this.sheet = new THREE.Mesh(kit.sheet, kit.sheetMaterial);
      this.flap = new THREE.Mesh(kit.folderFront, look.shared ? kit.sharedFrontMaterial : kit.folderFrontMaterial);
      this.flap.position.z = 0.06;
      this.body.add(back, this.sheet, this.flap);
    } else {
      const block = new THREE.Mesh(kit.page, look.shared ? kit.sharedFileMaterial : kit.fileMaterial);
      const face = new THREE.Mesh(kit.pageFace, kit.pageMaterial(extensionOf(look.name), look.shared));
      face.position.z = 0.085;
      const fold = new THREE.Mesh(kit.fold, look.shared ? kit.sharedFrontMaterial : kit.foldMaterial);
      fold.position.z = 0.09;
      this.body.add(block, face, fold);
      this.body.rotation.x = -0.14;
    }
    this.halo.material = look.shared ? kit.sharedHaloMaterial : kit.haloMaterial;
  }

  /** Returns false once a removed node has shrunk away. */
  update(blend: number, time: number, still: boolean): boolean {
    const { look } = this;
    if (!look) return this.alive;
    const ease = (from: number, to: number) => from + (to - from) * blend;
    this.group.position.lerp(this.target, this.dragging ? 1 : blend);
    const size = (look.large ? 1.28 : 1) * (look.selected ? 1.1 : this.hovered || this.dropTarget ? 1.06 : 1);
    this.scale = ease(this.scale, this.alive ? size : 0);
    this.group.scale.setScalar(Math.max(this.scale, 0.001));
    this.lift = ease(this.lift, look.selected ? 0.24 : this.hovered ? 0.1 : 0);
    this.openness = ease(this.openness, look.open || this.dropTarget ? 1 : 0);
    const float = still ? 0 : Math.sin(time * 1.3 + this.phase) * 0.025;
    this.body.position.y = 0.1 + this.lift + float;
    this.turn = ease(this.turn, look.selected && !still ? Math.sin(time * 1.1) * 0.32 : 0);
    this.body.rotation.y = this.turn;
    if (this.flap) this.flap.rotation.x = this.openness * 0.42;
    if (this.sheet) this.sheet.position.y = 0.04 + this.openness * 0.12;

    this.ring.visible = look.here || look.selected || this.dropTarget;
    this.ring.material = this.dropTarget ? this.kit.dropMaterial : this.kit.hereMaterial;
    const pulse = look.selected && !still ? 1 + Math.sin(time * 3) * 0.05 : 1;
    this.ring.scale.setScalar((this.node.kind === "directory" ? 1.02 : 0.78) * pulse);
    this.beam.visible = look.found;
    this.halo.visible = !look.dim;
    return this.alive || this.scale > 0.02;
  }

  dispose(): void {
    this.label.remove();
  }
}
