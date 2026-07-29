/**
 * The scene graph. Three.js only — no React, no server, no framework.
 *
 * The renderer is deliberately ignorant of cube rules. It knows how to draw a
 * sticker string, how to spin a layer, and how to turn a drag into a move
 * *request*. It never decides what the cube becomes; it reports intent and
 * waits to be told. That is why `paint` takes a full 54-character string: the
 * server's answer overwrites whatever the animation was doing, so a dropped
 * message or a second player's turn cannot leave the view lying.
 *
 * Geometry is built once and never rebuilt. All 26 cubies stay at their home
 * cells for the life of the page; a turn is a temporary re-parenting of nine
 * cubies into a pivot, and repainting is 54 material swaps. Nothing is
 * allocated per frame.
 */

import * as THREE from "three";
import { CUBIES, NORMAL, inLayer, type Cell } from "@/cube/facelets";
import { FACES, type Face, type Turn } from "@/cube/model";
import { type View } from "@/log/types";

/** Sticker palette. The only saturated colour anywhere in the interface. */
const PAINT = {
  U: "#eceae4",
  R: "#c8372d",
  F: "#2f9e63",
  D: "#e8b829",
  L: "#dd6b26",
  B: "#2f6bc4",
} as const satisfies Record<Face, string>;

const BODY = "#0e0e10";
const GAP = 1.02;
const BODY_SIZE = 0.97;
const STICKER = 0.82;
const STICKER_RADIUS = 0.13;
const TURN_MS = 170;
const DRAG_THRESHOLD = 7;

export type TurnRequest = { readonly face: Face; readonly turns: Turn };

export type SceneHandlers = {
  /** A drag across a sticker resolved to a move. */
  onTurn: (request: TurnRequest) => void;
  /** An orbit finished. Reports the camera-relative cube rotation. */
  onOrbit: (view: View) => void;
};

/** A rounded square, drawn once and shared by all 54 stickers. */
const stickerGeometry = (): THREE.ShapeGeometry => {
  const half = STICKER / 2;
  const r = STICKER_RADIUS;
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);
  return new THREE.ShapeGeometry(shape, 6);
};

/** Rotation that takes +Z onto a face's outward normal. */
const facing = (face: Face): THREE.Quaternion => {
  const target = new THREE.Vector3(...NORMAL[face]);
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), target);
};

type StickerMesh = THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial> & {
  userData: { face: Face; cell: Cell; index: number };
};

export class CubeScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly scene = new THREE.Scene();
  /** Everything that turns. Orbit rotates this, not the camera. */
  private readonly root = new THREE.Group();
  /** Borrows the nine cubies of the turning layer for the length of one turn. */
  private readonly pivot = new THREE.Group();
  private readonly bodies = new Map<string, THREE.Object3D>();
  private readonly stickers: StickerMesh[] = [];
  /** One material per colour, shared by every sticker showing it. Painting is
   *  a pointer swap, so a repaint allocates nothing. */
  private readonly materials: Record<Face, THREE.MeshStandardMaterial>;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private frame = 0;
  private turning = false;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly handlers: SceneHandlers,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = false;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    this.camera.position.set(0, 0, 10.5);

    this.materials = Object.fromEntries(
      FACES.map((face) => [
        face,
        new THREE.MeshStandardMaterial({ color: PAINT[face], roughness: 0.34, metalness: 0 }),
      ]),
    ) as Record<Face, THREE.MeshStandardMaterial>;

    this.scene.add(this.root);
    this.root.add(this.pivot);
    // No default orientation here: the caller applies the head entry's view,
    // and a second one written down would be a second source of truth for it.

    this.light();
    this.build();
    this.resize();
    this.listen();
    this.loop();
  }

  /**
   * Three lights, no shadow map.
   *
   * A shadow pass costs a second render of the whole scene to buy contact
   * shadows that a floating object never shows. Key, fill and rim separate the
   * six faces well enough that every face reads at any orientation, which is
   * the only thing the lighting has to achieve.
   */
  private light() {
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));

    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(5, 8, 7);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xbfd0e8, 0.75);
    fill.position.set(-7, -2, 4);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.5);
    rim.position.set(-3, 5, -8);
    this.scene.add(rim);
  }

  private build() {
    const bodyGeo = new THREE.BoxGeometry(BODY_SIZE, BODY_SIZE, BODY_SIZE);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: BODY,
      roughness: 0.62,
      metalness: 0.06,
    });

    const stickerGeo = stickerGeometry();

    for (const cubie of CUBIES) {
      const { x, y, z } = cubie.cell;
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.set(x * GAP, y * GAP, z * GAP);
      this.root.add(body);
      this.bodies.set(key(cubie.cell), body);

      for (const sticker of cubie.stickers) {
        const mesh = new THREE.Mesh(stickerGeo, this.materials[sticker.face]) as StickerMesh;
        const normal = new THREE.Vector3(...NORMAL[sticker.face]);
        mesh.quaternion.copy(facing(sticker.face));
        // 0.5 puts it on the surface; the epsilon avoids z-fighting with the body.
        mesh.position.copy(normal).multiplyScalar(BODY_SIZE / 2 + 0.006);
        mesh.userData = { face: sticker.face, cell: cubie.cell, index: sticker.index };
        body.add(mesh);
        this.stickers.push(mesh);
      }
    }
  }

  /** Applies a sticker string. Cheap enough to call on every server response. */
  paint(facelets: string) {
    for (const mesh of this.stickers) {
      const color = facelets[mesh.userData.index] as Face | undefined;
      if (color === undefined) continue;
      const material = this.materials[color];
      if (material !== undefined) mesh.material = material;
    }
  }

  setView(view: View) {
    this.root.quaternion.set(view.x, view.y, view.z, view.w).normalize();
  }

  get view(): View {
    const q = this.root.quaternion;
    return { x: q.x, y: q.y, z: q.z, w: q.w };
  }

  /**
   * Spins a layer, then repaints from `after` and puts the cubies back.
   *
   * The cubies never actually move. They are re-parented to a pivot, the pivot
   * is rotated, and at the end everything is restored to its home transform and
   * the new colours are painted on. The alternative — leaving cubies where the
   * rotation put them — means the scene graph slowly becomes a second source of
   * truth that has to agree with the server's, and it eventually will not.
   */
  spin(face: Face, turns: Turn, after: string): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.turning = true;

    const axis = new THREE.Vector3(...NORMAL[face]);
    const angle = -(Math.PI / 2) * turns;
    const members = CUBIES.filter((c) => inLayer(c.cell, face))
      .map((c) => this.bodies.get(key(c.cell)))
      .filter((b): b is THREE.Object3D => b !== undefined);

    this.pivot.quaternion.identity();
    for (const body of members) this.pivot.attach(body);

    const start = performance.now();
    const duration = TURN_MS * (turns === 2 ? 1.45 : 1);

    return new Promise<void>((resolve) => {
      const step = () => {
        if (this.disposed) return resolve();
        const p = Math.min(1, (performance.now() - start) / duration);
        this.pivot.quaternion.setFromAxisAngle(axis, angle * ease(p));

        if (p < 1) {
          requestAnimationFrame(step);
          return;
        }

        for (const body of members) this.root.attach(body);
        for (const cubie of CUBIES) {
          const body = this.bodies.get(key(cubie.cell));
          if (body === undefined) continue;
          body.position.set(cubie.cell.x * GAP, cubie.cell.y * GAP, cubie.cell.z * GAP);
          body.quaternion.identity();
        }
        this.pivot.quaternion.identity();

        this.paint(after);
        this.turning = false;
        resolve();
      };
      requestAnimationFrame(step);
    });
  }

  private listen() {
    this.canvas.addEventListener("pointerdown", this.onDown);
    addEventListener("resize", this.resize);
  }

  private onDown = (down: PointerEvent) => {
    if (this.turning) return;
    this.canvas.setPointerCapture(down.pointerId);

    const hit = this.pick(down);
    const startView = this.root.quaternion.clone();
    let orbited = false;
    let resolved = false;

    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - down.clientX;
      const dy = move.clientY - down.clientY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;

      if (hit === null) {
        // Background drag orbits. Screen x spins about world Y, screen y about
        // world X, applied on the left so the axes stay camera-relative rather
        // than following the cube into whatever orientation it reached.
        orbited = true;
        const spin = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(dy * 0.008, dx * 0.008, 0, "XYZ"),
        );
        this.root.quaternion.copy(spin.multiply(startView));
        return;
      }

      if (resolved) return;
      const request = this.resolve(hit, dx, dy);
      if (request === null) return;
      resolved = true;
      this.handlers.onTurn(request);
    };

    const onUp = () => {
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      if (orbited) this.handlers.onOrbit(this.view);
    };

    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
  };

  private pick(event: PointerEvent): StickerMesh | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.stickers, false);
    return hits.length > 0 ? (hits[0].object as StickerMesh) : null;
  }

  /**
   * Turns a screen drag across a sticker into a move.
   *
   * The two axes tangent to the hit face are projected into screen space and
   * the one closer to the drag direction wins. The rotation axis is then the
   * cross product of the face normal with that tangent, and the layer is the
   * hit cubie's coordinate along it. A drag that lands on the middle slice
   * returns null: M, E and S are not in the move set, and inventing a nearby
   * outer-layer turn would move a layer the user did not touch.
   */
  private resolve(hit: StickerMesh, dx: number, dy: number): TurnRequest | null {
    const normal = new THREE.Vector3(...NORMAL[hit.userData.face]).applyQuaternion(
      this.root.quaternion,
    );

    const drag = new THREE.Vector2(dx, -dy).normalize();
    let best: { tangent: THREE.Vector3; score: number } | null = null;

    for (const face of FACES) {
      const world = new THREE.Vector3(...NORMAL[face]);
      const rotated = world.clone().applyQuaternion(this.root.quaternion);
      if (Math.abs(rotated.dot(normal)) > 0.9) continue; // parallel to the face

      const screen = project(rotated, this.camera);
      if (screen.lengthSq() < 1e-6) continue;
      const score = screen.normalize().dot(drag);
      if (best === null || score > best.score) best = { tangent: world, score };
    }

    if (best === null || best.score < 0.35) return null;

    const faceNormal = new THREE.Vector3(...NORMAL[hit.userData.face]);
    const axis = new THREE.Vector3().crossVectors(faceNormal, best.tangent).round();

    const { x, y, z } = hit.userData.cell;
    const layer = new THREE.Vector3(x, y, z).dot(axis);
    if (layer === 0) return null;

    const outward = axis.clone().multiplyScalar(layer);
    const face = FACES.find((f) => {
      const n = NORMAL[f];
      return n[0] === outward.x && n[1] === outward.y && n[2] === outward.z;
    });
    if (face === undefined) return null;

    // Dragging along the chosen tangent is a positive rotation about `axis`.
    // For the near layer that reads as counter-clockwise on its own face.
    return { face, turns: layer > 0 ? 3 : 1 };
  }

  private resize = () => {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    removeEventListener("resize", this.resize);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.renderer.dispose();
  }
}

const key = (cell: Cell): string => `${cell.x},${cell.y},${cell.z}`;

/** Direction of a world vector in screen space, as seen by the camera. */
const project = (world: THREE.Vector3, camera: THREE.Camera): THREE.Vector2 => {
  const origin = new THREE.Vector3(0, 0, 0).project(camera);
  const tip = world.clone().multiplyScalar(0.35).project(camera);
  return new THREE.Vector2(tip.x - origin.x, tip.y - origin.y);
};

/** Ease-out cubic. A turn should decelerate into its detent, not coast. */
const ease = (t: number): number => 1 - Math.pow(1 - t, 3);
