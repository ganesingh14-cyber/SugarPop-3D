import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BoardCell,
  BoosterKind,
  CANDY_PALETTE,
  GameHudSnapshot,
  LevelDefinition,
} from './types';
import {
  allocCandyId,
  buildBoardFromLevel,
  CellCoord,
  countFrosting,
  expandSpecialClears,
  findHintMove,
  findMatches,
  shuffleBoardCandies,
} from './matchLogic';
import {
  buildCandyMesh,
  createProceduralAssets,
  createSharedCandyGeoms,
  ProceduralAssets,
  SharedCandyGeoms,
} from './candyModels';
import { createSeededRng } from './levels';
import { soundEngine } from './soundEngine';

const CELL_SPACING = 1.04;
const GRAVITY = 36;
const RESTITUTION = 0.28;

// Reusable module-scope math helpers (zero GC inside tick loop)
const _v2 = new THREE.Vector2();
const _v3 = new THREE.Vector3();

interface CandyActor {
  id: number;
  mesh: THREE.Group;
  r: number;
  c: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  // Squash-and-stretch spring state
  sx: number;
  sy: number;
  sz: number;
  svy: number;
  rotZ: number;
  wobblePhase: number;
  baseY: number;
  targetX: number;
  targetZ: number;
  falling: boolean;
  scaleFactor: number;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
}

interface BeamEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  baseScale: THREE.Vector3;
}

interface ShockwaveEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: GameHudSnapshot) => void;
  onComboEvent: (label: string, points: number, combo: number, screenX: number, screenY: number) => void;
  onMoveScored?: (deltaScore: number, combo: number, clearedCount: number) => void;
  onGameEnd?: (phase: 'won' | 'lost', score: number, maxCombo: number, stars: number) => void;
  onBoosterError?: (msg: string) => void;
}

export class CandySceneController {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private assets: ProceduralAssets;
  private geoms: SharedCandyGeoms;
  private boardRoot = new THREE.Group();
  private candyRoot = new THREE.Group();
  private fxRoot = new THREE.Group();
  private decorRoot = new THREE.Group();
  private raycaster = new THREE.Raycaster();
  private hitTiles: THREE.Mesh[] = [];
  private frostMeshes = new Map<string, THREE.Mesh>();
  private waferMeshes = new Map<string, THREE.Mesh>();
  private actors = new Map<number, CandyActor>();
  private debris: DebrisParticle[] = [];
  private beams: BeamEffect[] = [];
  private waves: ShockwaveEffect[] = [];
  private selectRing: THREE.Mesh;
  private hoverRing: THREE.Mesh;
  private hintRingA: THREE.Mesh;
  private hintRingB: THREE.Mesh;

  // Game state
  private level: LevelDefinition;
  private board: BoardCell[][] = [];
  private rng: () => number = Math.random;
  private score = 0;
  private movesLeft = 24;
  private combo = 0;
  private maxCombo = 0;
  private phase: 'playing' | 'won' | 'lost' = 'playing';
  private busy = false;
  private boosters: Record<BoosterKind, number> = {
    mallet: 2,
    'row-blast': 1,
    prism: 1,
    shuffle: 2,
  };
  private activeBooster: BoosterKind | null = null;
  private selected: CellCoord | null = null;
  private dragStart: CellCoord | null = null;
  private dragStartPos = { x: 0, y: 0 };
  private hintPair: [CellCoord, CellCoord] | null = null;
  private idleSeconds = 0;
  private cameraShake = 0;
  private baseCamPos = new THREE.Vector3(0, 10.6, 8.8);
  private lookTarget = new THREE.Vector3(0, 0.15, -0.55);

  // Swap animation state
  private swapAnim: {
    a: CandyActor;
    b: CandyActor;
    aCoord: CellCoord;
    bCoord: CellCoord;
    t: number;
    duration: number;
    reverting: boolean;
  } | null = null;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private pendingTimeouts: number[] = [];
  private debrisGeom = new THREE.DodecahedronGeometry(0.11, 0);
  private beamGeom = new THREE.BoxGeometry(1, 0.24, 0.24);
  private waveGeom = new THREE.RingGeometry(0.25, 0.48, 32);

  // Camera orbit tilt for fun inspection
  private userYaw = 0;
  private targetYaw = 0;
  private viewMode: '3d' | 'top' = '3d';
  private darkMode = false;
  private skyMesh: THREE.Mesh | null = null;
  private floorMesh: THREE.Mesh | null = null;
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.DirectionalLight | null = null;

  constructor(container: HTMLElement, initialLevel: LevelDefinition, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.level = initialLevel;

    // Detect software WebGL strictly for rendering cost / pacing
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    container.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xfce7f3);
    // Distant linear fog keeps the board and every candy 100% razor-sharp with ZERO haze
    this.scene.fog = new THREE.Fog(0xfde8f2, 26, 58);

    // Studio environment reflection map via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 720);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 90);
    this.camera.position.copy(this.baseCamPos);
    this.camera.lookAt(this.lookTarget);

    this.assets = createProceduralAssets(this.renderer);
    this.geoms = createSharedCandyGeoms();

    this.setupLighting();
    this.setupEnvironmentDecor();

    this.scene.add(this.boardRoot);
    this.scene.add(this.candyRoot);
    this.scene.add(this.fxRoot);
    this.scene.add(this.decorRoot);

    // Selection & hint rings
    const ringGeo = new THREE.RingGeometry(0.41, 0.51, 32);
    this.selectRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }),
    );
    this.selectRing.rotation.x = -Math.PI / 2;
    this.selectRing.visible = false;
    this.fxRoot.add(this.selectRing);

    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.39, 0.46, 32),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
    this.fxRoot.add(this.hoverRing);

    const hintMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.hintRingA = new THREE.Mesh(ringGeo, hintMat);
    this.hintRingB = new THREE.Mesh(ringGeo, hintMat);
    this.hintRingA.rotation.x = -Math.PI / 2;
    this.hintRingB.rotation.x = -Math.PI / 2;
    this.hintRingA.visible = false;
    this.hintRingB.visible = false;
    this.fxRoot.add(this.hintRingA, this.hintRingB);

    this.loadLevel(initialLevel);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  private setupLighting(): void {
    // Cool sky / warm ground hemisphere fill (balanced so colors stay rich and vivid)
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xfce7f3, 0.72);
    this.hemiLight = hemi;
    this.scene.add(hemi);

    // Warm studio key light with tight shadows
    const key = new THREE.DirectionalLight(0xfffaf0, 1.35);
    key.position.set(7.5, 16, 9.5);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 36;
    const d = 7.5;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.keyLight = key;
    this.scene.add(key);

    // Crisp rim light for candy separation
    const rim = new THREE.DirectionalLight(0xdbeafe, 0.55);
    rim.position.set(-8, 9, -9);
    this.rimLight = rim;
    this.scene.add(rim);
  }

  private setupEnvironmentDecor(): void {
    // Sky dome gradient sphere
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(48, 24, 16),
      new THREE.MeshBasicMaterial({ map: this.assets.skyTexLight, side: THREE.BackSide, fog: false }),
    );
    this.skyMesh = sky;
    this.scene.add(sky);

    // Soft pastel studio floor far below board for spatial grounding
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 36, 0.4, 48),
      new THREE.MeshStandardMaterial({ color: 0xfff1f5, roughness: 0.78, metalness: 0.02 }),
    );
    floor.position.y = -2.2;
    floor.receiveShadow = true;
    this.floorMesh = floor;
    this.scene.add(floor);

    // Playful distant peppermint pillars & gumdrop hills outside board perimeter
    const pillarMat = new THREE.MeshPhysicalMaterial({
      map: this.assets.peppermintTex,
      roughness: 0.22,
      clearcoat: 0.85,
    });
    const pillarCoords: [number, number, number][] = [
      [-8.6, -5.8, 1.0],
      [8.6, -5.8, 1.15],
      [-9.8, 2.2, 0.9],
      [9.8, 2.0, 0.95],
      [-6.5, -8.8, 1.3],
      [6.8, -8.6, 1.25],
    ];
    for (const [px, pz, s] of pillarCoords) {
      const grp = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * s, 0.52 * s, 5.2 * s, 18), pillarMat);
      shaft.position.y = 0.4 * s;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.62 * s, 18, 14), this.assets.trayTrimMat);
      cap.position.y = 3.05 * s;
      grp.add(shaft, cap);
      grp.position.set(px, -0.5, pz);
      this.decorRoot.add(grp);
    }

    // Floating pastel candy rings drifting gently in background
    const ringColors = [0xf472b6, 0x38bdf8, 0xfacc15, 0xa78bfa, 0x34d399];
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rad = 11.5 + (i % 3) * 2.8;
      const item = new THREE.Mesh(
        new THREE.TorusGeometry(0.55 + (i % 2) * 0.25, 0.16, 12, 24),
        new THREE.MeshPhysicalMaterial({
          color: ringColors[i % ringColors.length],
          roughness: 0.2,
          clearcoat: 0.9,
        }),
      );
      item.position.set(Math.cos(ang) * rad, 1.2 + Math.sin(i * 1.9) * 2.4, Math.sin(ang) * rad - 2);
      item.rotation.set(i * 0.6, i * 0.9, 0);
      item.userData.floatBase = item.position.y;
      item.userData.floatOffset = i * 0.85;
      this.decorRoot.add(item);
    }
  }

  private gridToWorld(r: number, c: number): { x: number; z: number } {
    const size = this.level.size;
    const offset = (size - 1) * 0.5;
    return {
      x: (c - offset) * CELL_SPACING,
      z: (r - offset) * CELL_SPACING,
    };
  }

  private schedule(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.pendingTimeouts = this.pendingTimeouts.filter((x) => x !== id);
      if (!this.disposed) fn();
    }, ms);
    this.pendingTimeouts.push(id);
  }

  private clearTimeouts(): void {
    for (const id of this.pendingTimeouts) window.clearTimeout(id);
    this.pendingTimeouts = [];
  }

  public loadLevel(level: LevelDefinition, seedOverride?: number): void {
    this.clearTimeouts();
    this.level = level;
    this.rng = createSeededRng(seedOverride ?? level.seed ?? Math.floor(Math.random() * 1e9));
    this.score = 0;
    this.movesLeft = level.moves;
    this.combo = 0;
    this.maxCombo = 0;
    this.phase = 'playing';
    this.busy = false;
    this.selected = null;
    this.dragStart = null;
    this.swapAnim = null;
    this.activeBooster = null;
    this.hintPair = null;
    this.idleSeconds = 0;
    this.boosters = {
      mallet: 2,
      'row-blast': 1,
      prism: 1,
      shuffle: 2,
    };

    // Frame camera distance cleanly based on grid size (6..8)
    const camScale = level.size / 8;
    this.baseCamPos.set(0, 9.6 * camScale + 0.9, 8.1 * camScale + 0.6);

    // Clear existing board meshes
    this.boardRoot.clear();
    this.candyRoot.clear();
    this.hitTiles = [];
    this.frostMeshes.clear();
    this.waferMeshes.clear();
    this.actors.clear();
    this.selectRing.visible = false;
    this.hoverRing.visible = false;
    this.hintRingA.visible = false;
    this.hintRingB.visible = false;

    this.board = buildBoardFromLevel(level, seedOverride ?? level.seed);

    // Sculpted confectionery tray beneath the grid
    const span = level.size * CELL_SPACING + 0.56;
    const trayBase = new THREE.Mesh(new THREE.BoxGeometry(span, 0.52, span), this.assets.trayBaseMat);
    trayBase.position.y = -0.34;
    trayBase.receiveShadow = true;
    trayBase.castShadow = true;
    this.boardRoot.add(trayBase);

    // Glossy pink rim border rails
    const railH = 0.28;
    const railT = 0.26;
    const railGeomX = new THREE.BoxGeometry(span + railT * 2, railH, railT);
    const railGeomZ = new THREE.BoxGeometry(railT, railH, span);
    const topRail = new THREE.Mesh(railGeomX, this.assets.trayTrimMat);
    topRail.position.set(0, -0.02, -span / 2 - railT / 2);
    const botRail = new THREE.Mesh(railGeomX, this.assets.trayTrimMat);
    botRail.position.set(0, -0.02, span / 2 + railT / 2);
    const leftRail = new THREE.Mesh(railGeomZ, this.assets.trayTrimMat);
    leftRail.position.set(-span / 2 - railT / 2, -0.02, 0);
    const rightRail = new THREE.Mesh(railGeomZ, this.assets.trayTrimMat);
    rightRail.position.set(span / 2 + railT / 2, -0.02, 0);
    this.boardRoot.add(topRail, botRail, leftRail, rightRail);

    // Gold corner finials
    const corners: [number, number][] = [
      [-span / 2 - railT / 2, -span / 2 - railT / 2],
      [span / 2 + railT / 2, -span / 2 - railT / 2],
      [-span / 2 - railT / 2, span / 2 + railT / 2],
      [span / 2 + railT / 2, span / 2 + railT / 2],
    ];
    const finialGeo = new THREE.SphereGeometry(0.24, 16, 12);
    for (const [cx, cz] of corners) {
      const f = new THREE.Mesh(finialGeo, this.assets.goldMat);
      f.position.set(cx, 0.14, cz);
      this.boardRoot.add(f);
    }

    // Individual tile pedestals, frosting slabs, wafer blocks & candy actors
    const tileGeo = new THREE.BoxGeometry(0.96, 0.14, 0.96);
    const hitGeo = new THREE.BoxGeometry(0.98, 0.85, 0.98);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (let r = 0; r < level.size; r++) {
      for (let c = 0; c < level.size; c++) {
        const cell = this.board[r][c];
        if (cell.kind === 'void') continue;
        const { x, z } = this.gridToWorld(r, c);

        const tileMat = (r + c) % 2 === 0 ? this.assets.boardTileLight : this.assets.boardTileDark;
        const tile = new THREE.Mesh(tileGeo, tileMat);
        tile.position.set(x, -0.06, z);
        tile.receiveShadow = true;
        this.boardRoot.add(tile);

        // Invisible raycast proxy tile
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.set(x, 0.35, z);
        hit.userData.coord = { r, c };
        this.boardRoot.add(hit);
        this.hitTiles.push(hit);

        if (cell.kind === 'wafer') {
          const wMesh = new THREE.Mesh(this.geoms.waferBlock, this.assets.waferMat);
          wMesh.position.set(x, 0.32, z);
          wMesh.castShadow = true;
          wMesh.receiveShadow = true;
          this.boardRoot.add(wMesh);
          this.waferMeshes.set(`${r},${c}`, wMesh);
          continue;
        }

        if (cell.frosting > 0) {
          this.syncFrostMesh(r, c, cell.frosting);
        }

        if (cell.candy) {
          const dropOffset = 1.6 + (level.size - r) * 0.52 + this.rng() * 0.7;
          this.spawnActor(cell.candy.id, cell.candy.color, cell.candy.special, r, c, dropOffset);
        }
      }
    }

    this.emitHud();
  }

  private syncFrostMesh(r: number, c: number, layer: number): void {
    const key = `${r},${c}`;
    const existing = this.frostMeshes.get(key);
    if (layer <= 0) {
      if (existing) {
        this.boardRoot.remove(existing);
        this.frostMeshes.delete(key);
      }
      return;
    }
    const { x, z } = this.gridToWorld(r, c);
    const mat = layer >= 2 ? this.assets.frostMat2 : this.assets.frostMat1;
    if (existing) {
      existing.material = mat;
      existing.scale.y = layer >= 2 ? 1.4 : 0.9;
    } else {
      const m = new THREE.Mesh(this.geoms.frostSlab, mat);
      m.position.set(x, 0.05, z);
      m.scale.y = layer >= 2 ? 1.4 : 0.9;
      m.receiveShadow = true;
      this.boardRoot.add(m);
      this.frostMeshes.set(key, m);
    }
  }

  private spawnActor(
    id: number,
    color: number,
    special: BoardCell['candy'] extends infer T ? (T extends { special: infer S } ? S : never) : never,
    r: number,
    c: number,
    startHeight = 0,
  ): CandyActor {
    const { x, z } = this.gridToWorld(r, c);
    const mesh = buildCandyMesh(color, special, this.assets, this.geoms);
    const baseY = 0.44;
    mesh.position.set(x, baseY + startHeight, z);
    this.candyRoot.add(mesh);

    const actor: CandyActor = {
      id,
      mesh,
      r,
      c,
      x,
      y: baseY + startHeight,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      svy: 0,
      rotZ: 0,
      wobblePhase: this.rng() * Math.PI * 2,
      baseY,
      targetX: x,
      targetZ: z,
      falling: startHeight > 0.01,
      scaleFactor: 1,
    };
    this.actors.set(id, actor);
    return actor;
  }

  public activateBooster(kind: BoosterKind): void {
    soundEngine.unlock();
    if (this.phase !== 'playing' || this.busy) return;
    if (this.boosters[kind] <= 0) {
      this.callbacks.onBoosterError?.(`No ${kind} charges left.`);
      return;
    }

    if (kind === 'shuffle') {
      this.boosters.shuffle -= 1;
      this.activeBooster = null;
      this.performShuffle();
      this.emitHud();
      return;
    }

    this.activeBooster = this.activeBooster === kind ? null : kind;
    soundEngine.playSelect();
    this.emitHud();
  }

  public performShuffle(): void {
    this.busy = true;
    this.selected = null;
    this.selectRing.visible = false;
    this.hintPair = null;
    this.hintRingA.visible = false;
    this.hintRingB.visible = false;

    shuffleBoardCandies(this.board, this.level.numColors, this.rng);
    // Toss every candy into the air with lively ballistic bounce!
    for (let r = 0; r < this.level.size; r++) {
      for (let c = 0; c < this.level.size; c++) {
        const piece = this.board[r][c].candy;
        if (!piece) continue;
        const actor = this.actors.get(piece.id);
        if (actor) {
          const { x, z } = this.gridToWorld(r, c);
          actor.r = r;
          actor.c = c;
          actor.targetX = x;
          actor.targetZ = z;
          actor.y += 1.4 + this.rng() * 1.1;
          actor.vy = 5.5 + this.rng() * 3.0;
          actor.falling = true;
        }
      }
    }
    soundEngine.playColorBomb();
    this.schedule(() => {
      this.busy = false;
      this.emitHud();
    }, 520);
  }

  public showHintNow(): void {
    this.hintPair = findHintMove(this.board);
    this.idleSeconds = 6;
    soundEngine.playSelect();
  }

  public rotateCamera(dir: number): void {
    this.targetYaw = Math.max(-0.55, Math.min(0.55, this.targetYaw + dir * 0.25));
  }

  public setDisplayMode(dark: boolean): void {
    this.darkMode = dark;
    this.assets.applyTheme(dark);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(dark ? 0x120e24 : 0xfce7f3);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(dark ? 0x140f28 : 0xfde8f2);
    }
    if (this.skyMesh) {
      const sm = this.skyMesh.material as THREE.MeshBasicMaterial;
      sm.map = dark ? this.assets.skyTexDark : this.assets.skyTexLight;
      sm.needsUpdate = true;
    }
    if (this.floorMesh) {
      (this.floorMesh.material as THREE.MeshStandardMaterial).color.setHex(dark ? 0x18132e : 0xfff1f5);
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(dark ? 0xa5b4fc : 0xe0f2fe);
      this.hemiLight.groundColor.setHex(dark ? 0x1e1b4b : 0xfce7f3);
      this.hemiLight.intensity = dark ? 0.65 : 0.72;
    }
    if (this.keyLight) {
      this.keyLight.intensity = dark ? 1.25 : 1.35;
    }
    if (this.rimLight) {
      this.rimLight.intensity = dark ? 0.8 : 0.55;
    }
  }

  public setViewMode(mode: '3d' | 'top'): void {
    this.viewMode = mode;
    if (mode === 'top') {
      this.targetYaw = 0;
    }
  }

  // Incoming real-time multiplayer attack! Drops frosting layers onto active tiles
  public receiveAttackFrost(count = 1): void {
    if (this.phase !== 'playing') return;
    soundEngine.playAttack();
    this.cameraShake = Math.max(this.cameraShake, 0.24);
    const candidates: CellCoord[] = [];
    for (let r = 0; r < this.level.size; r++) {
      for (let c = 0; c < this.level.size; c++) {
        if (this.board[r][c].kind === 'active' && this.board[r][c].frosting < 2) {
          candidates.push({ r, c });
        }
      }
    }
    for (let i = 0; i < count && candidates.length > 0; i++) {
      const idx = Math.floor(Math.random() * candidates.length);
      const { r, c } = candidates.splice(idx, 1)[0];
      this.board[r][c].frosting = Math.min(2, this.board[r][c].frosting + 1);
      this.syncFrostMesh(r, c, this.board[r][c].frosting);
      const { x, z } = this.gridToWorld(r, c);
      this.spawnDebris(x, 0.4, z, 0x38bdf8, 8);
    }
    this.emitHud();
  }

  public forceTimeUp(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'lost';
    this.emitHud();
  }

  private emitHud(): void {
    const ratio = this.score / Math.max(1, this.level.targetScore);
    const stars = ratio >= 1.75 ? 3 : ratio >= 1.3 ? 2 : ratio >= 1 ? 1 : 0;
    this.callbacks.onHudUpdate({
      score: this.score,
      targetScore: this.level.targetScore,
      movesLeft: this.movesLeft,
      maxMoves: this.level.moves,
      frostingLeft: countFrosting(this.board),
      combo: this.combo,
      maxCombo: this.maxCombo,
      stars,
      phase: this.phase,
      busy: this.busy,
      boosters: { ...this.boosters },
      activeBooster: this.activeBooster,
      hintAvailable: Boolean(findHintMove(this.board)),
    });
  }

  private spawnDebris(x: number, y: number, z: number, colorHex: number | string, count = 10): void {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.16,
      clearcoat: 1.0,
    });
    const cap = this.isSoftwareGl ? 6 : count;
    for (let i = 0; i < cap; i++) {
      const m = new THREE.Mesh(this.debrisGeom, mat);
      m.position.set(x, y, z);
      m.scale.setScalar(0.55 + Math.random() * 0.9);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 4.4;
      this.fxRoot.add(m);
      this.debris.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 3.5 + Math.random() * 4.6,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.45,
      });
    }
  }

  private spawnBeam(r: number, c: number, horizontal: boolean, colorHex: number): void {
    const { x, z } = this.gridToWorld(r, c);
    const len = this.level.size * CELL_SPACING + 1.2;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(this.beamGeom, mat);
    mesh.position.set(horizontal ? 0 : x, 0.48, horizontal ? z : 0);
    const baseScale = horizontal ? new THREE.Vector3(len, 1.5, 1.5) : new THREE.Vector3(1.5, 1.5, len);
    if (!horizontal) mesh.rotation.y = Math.PI / 2;
    mesh.scale.copy(horizontal ? new THREE.Vector3(len, 1.5, 1.5) : new THREE.Vector3(len, 1.5, 1.5));
    this.fxRoot.add(mesh);
    this.beams.push({ mesh, life: 0, maxLife: 0.34, baseScale });
  }

  private spawnShockwave(x: number, z: number, colorHex: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.waveGeom, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.38, z);
    this.fxRoot.add(mesh);
    this.waves.push({ mesh, life: 0, maxLife: 0.42 });
  }

  private projectToScreen(x: number, y: number, z: number): { x: number; y: number } {
    _v3.set(x, y, z).project(this.camera);
    return {
      x: ((_v3.x + 1) / 2) * this.container.clientWidth,
      y: ((-_v3.y + 1) / 2) * this.container.clientHeight,
    };
  }

  private getCellFromEvent(e: PointerEvent): CellCoord | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _v2.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _v2.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_v2, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitTiles, false);
    if (hits.length === 0) return null;
    return hits[0].object.userData.coord as CellCoord;
  }

  private handleCellPress(coord: CellCoord): void {
    soundEngine.unlock();
    if (this.phase !== 'playing' || this.busy) return;
    this.idleSeconds = 0;
    this.hintPair = null;
    this.hintRingA.visible = false;
    this.hintRingB.visible = false;

    const cell = this.board[coord.r]?.[coord.c];
    if (!cell || cell.kind === 'void') return;

    // Active booster execution!
    if (this.activeBooster) {
      this.executeBoosterAt(this.activeBooster, coord);
      return;
    }

    if (cell.kind !== 'active' || !cell.candy) return;

    soundEngine.playSelect();
    const actor = this.actors.get(cell.candy.id);
    if (actor) {
      actor.svy -= 2.2;
      actor.sy = 0.86;
      actor.sx = 1.1;
      actor.sz = 1.1;
    }

    if (!this.selected) {
      this.selected = coord;
      const { x, z } = this.gridToWorld(coord.r, coord.c);
      this.selectRing.position.set(x, 0.14, z);
      this.selectRing.visible = true;
      return;
    }

    if (this.selected.r === coord.r && this.selected.c === coord.c) {
      this.selected = null;
      this.selectRing.visible = false;
      return;
    }

    const dr = Math.abs(this.selected.r - coord.r);
    const dc = Math.abs(this.selected.c - coord.c);
    if (dr + dc === 1) {
      const first = this.selected;
      this.selected = null;
      this.selectRing.visible = false;
      this.attemptSwap(first, coord);
    } else {
      this.selected = coord;
      const { x, z } = this.gridToWorld(coord.r, coord.c);
      this.selectRing.position.set(x, 0.14, z);
      this.selectRing.visible = true;
    }
  }

  private executeBoosterAt(kind: BoosterKind, coord: CellCoord): void {
    const cell = this.board[coord.r][coord.c];
    this.activeBooster = null;
    this.boosters[kind] = Math.max(0, this.boosters[kind] - 1);

    if (kind === 'mallet') {
      this.busy = true;
      this.combo = 1;
      soundEngine.playBomb();
      this.cameraShake = 0.25;
      const { x, z } = this.gridToWorld(coord.r, coord.c);
      this.spawnShockwave(x, z, 0xfbbf24);
      if (cell.kind === 'wafer') {
        cell.kind = 'active';
        const wm = this.waferMeshes.get(`${coord.r},${coord.c}`);
        if (wm) {
          this.boardRoot.remove(wm);
          this.waferMeshes.delete(`${coord.r},${coord.c}`);
        }
        this.spawnDebris(x, 0.4, z, 0x92400e, 14);
        this.score += 180;
        this.applyGravityAndRefill();
      } else {
        this.clearCells([coord], []);
      }
      this.emitHud();
      return;
    }

    if (kind === 'row-blast') {
      this.busy = true;
      this.combo = 1;
      soundEngine.playStripeBlast();
      this.cameraShake = 0.3;
      this.spawnBeam(coord.r, coord.c, true, 0xf472b6);
      const rowCells: CellCoord[] = [];
      for (let c = 0; c < this.level.size; c++) {
        if (this.board[coord.r][c].kind !== 'void') rowCells.push({ r: coord.r, c });
      }
      this.clearCells(rowCells, []);
      this.emitHud();
      return;
    }

    if (kind === 'prism') {
      if (cell.kind !== 'active' || !cell.candy) {
        this.boosters.prism += 1;
        this.emitHud();
        return;
      }
      const oldActor = this.actors.get(cell.candy.id);
      if (oldActor) {
        this.candyRoot.remove(oldActor.mesh);
        this.actors.delete(cell.candy.id);
      }
      cell.candy.color = -1;
      cell.candy.special = 'color-bomb';
      const na = this.spawnActor(cell.candy.id, -1, 'color-bomb', coord.r, coord.c, 0.35);
      na.sy = 1.25;
      soundEngine.playColorBomb();
      const { x, z } = this.gridToWorld(coord.r, coord.c);
      this.spawnDebris(x, 0.5, z, 0xa855f7, 14);
      this.emitHud();
    }
  }

  private attemptSwap(aCoord: CellCoord, bCoord: CellCoord): void {
    const cellA = this.board[aCoord.r][aCoord.c];
    const cellB = this.board[bCoord.r][bCoord.c];
    if (!cellA.candy || !cellB.candy) return;
    const actorA = this.actors.get(cellA.candy.id);
    const actorB = this.actors.get(cellB.candy.id);
    if (!actorA || !actorB) return;

    this.busy = true;
    soundEngine.playSwap();

    // Perform logical swap
    const temp = cellA.candy;
    cellA.candy = cellB.candy;
    cellB.candy = temp;

    this.swapAnim = {
      a: actorA,
      b: actorB,
      aCoord,
      bCoord,
      t: 0,
      duration: 0.16,
      reverting: false,
    };
  }

  private finishSwap(aCoord: CellCoord, bCoord: CellCoord, actorA: CandyActor, actorB: CandyActor): void {
    const cellA = this.board[aCoord.r][aCoord.c];
    const cellB = this.board[bCoord.r][bCoord.c];
    const pA = cellA.candy!;
    const pB = cellB.candy!;

    // Update actor coordinates & targets
    actorA.r = bCoord.r;
    actorA.c = bCoord.c;
    const posB = this.gridToWorld(bCoord.r, bCoord.c);
    actorA.targetX = posB.x;
    actorA.targetZ = posB.z;

    actorB.r = aCoord.r;
    actorB.c = aCoord.c;
    const posA = this.gridToWorld(aCoord.r, aCoord.c);
    actorB.targetX = posA.x;
    actorB.targetZ = posA.z;

    // Special Color Bomb swap!
    if (pA.special === 'color-bomb' || pB.special === 'color-bomb') {
      this.consumeMove();
      this.combo = 1;
      soundEngine.playColorBomb();
      this.cameraShake = 0.36;
      const targetColor = pA.special === 'color-bomb' ? pB.color : pA.color;
      const hits: CellCoord[] = [aCoord, bCoord];
      for (let r = 0; r < this.level.size; r++) {
        for (let c = 0; c < this.level.size; c++) {
          const piece = this.board[r][c].candy;
          if (!piece) continue;
          if (targetColor === -1 || piece.color === targetColor) {
            hits.push({ r, c });
          }
        }
      }
      this.clearCells(hits, [aCoord, bCoord]);
      return;
    }

    // Two special candies swapped together -> Mega blast!
    if (pA.special !== 'none' && pB.special !== 'none') {
      this.consumeMove();
      this.combo = 1;
      soundEngine.playBomb();
      this.cameraShake = 0.42;
      const hits: CellCoord[] = [];
      for (let r = 0; r < this.level.size; r++) hits.push({ r, c: bCoord.c });
      for (let c = 0; c < this.level.size; c++) hits.push({ r: bCoord.r, c });
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = bCoord.r + dr;
          const cc = bCoord.c + dc;
          if (rr >= 0 && rr < this.level.size && cc >= 0 && cc < this.level.size) {
            hits.push({ r: rr, c: cc });
          }
        }
      }
      this.spawnBeam(bCoord.r, bCoord.c, true, 0xfde047);
      this.spawnBeam(bCoord.r, bCoord.c, false, 0xf43f5e);
      this.clearCells(hits, []);
      return;
    }

    // Standard match check
    const matches = findMatches(this.board, [aCoord, bCoord]);
    if (matches.length === 0) {
      // Revert swap with bounce feedback
      soundEngine.playInvalid();
      const tmp = cellA.candy;
      cellA.candy = cellB.candy;
      cellB.candy = tmp;
      actorA.r = aCoord.r;
      actorA.c = aCoord.c;
      actorB.r = bCoord.r;
      actorB.c = bCoord.c;
      this.swapAnim = {
        a: actorA,
        b: actorB,
        aCoord: bCoord,
        bCoord: aCoord,
        t: 0,
        duration: 0.16,
        reverting: true,
      };
      return;
    }

    this.consumeMove();
    this.combo = 0;
    this.resolveMatches(matches);
  }

  private consumeMove(): void {
    if (this.level.mode !== 'multiplayer') {
      this.movesLeft = Math.max(0, this.movesLeft - 1);
    }
  }

  private resolveMatches(matches: ReturnType<typeof findMatches>): void {
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);

    const toClear: CellCoord[] = [];
    const spawns: { coord: CellCoord; color: number; special: BoardCell['candy'] extends infer T ? (T extends { special: infer S } ? S : never) : never }[] = [];
    for (const g of matches) {
      for (const cell of g.cells) toClear.push(cell);
      if (g.spawnSpecial !== 'none') {
        spawns.push({
          coord: g.spawnAt,
          color: g.spawnSpecial === 'color-bomb' ? -1 : g.color,
          special: g.spawnSpecial,
        });
      }
    }

    this.clearCells(toClear, [], spawns);
  }

  private clearCells(
    initial: CellCoord[],
    _prefer: CellCoord[],
    spawns: { coord: CellCoord; color: number; special: BoardCell['candy'] extends infer T ? (T extends { special: infer S } ? S : never) : never }[] = [],
  ): void {
    const { cleared, triggeredRows, triggeredCols, bombCenters } = expandSpecialClears(this.board, initial);

    if (triggeredRows.length > 0 || triggeredCols.length > 0) {
      soundEngine.playStripeBlast();
      this.cameraShake = Math.max(this.cameraShake, 0.28);
      for (const r of triggeredRows) this.spawnBeam(r, 0, true, 0xf43f5e);
      for (const c of triggeredCols) this.spawnBeam(0, c, false, 0x38bdf8);
    }
    if (bombCenters.length > 0) {
      soundEngine.playBomb();
      this.cameraShake = Math.max(this.cameraShake, 0.36);
      for (const bc of bombCenters) {
        const { x, z } = this.gridToWorld(bc.r, bc.c);
        this.spawnShockwave(x, z, 0xfbbf24);
      }
    }

    soundEngine.playMatch(this.combo, cleared.length);
    if (this.combo >= 3) this.cameraShake = Math.max(this.cameraShake, 0.16 + this.combo * 0.03);

    const points = Math.round(cleared.length * 60 * (1 + (this.combo - 1) * 0.45));
    this.score += points;

    // Average world position for floating combo callout
    let sumX = 0;
    let sumZ = 0;
    let hitCount = 0;

    // Break adjacent wafers
    const waferBreaks = new Set<string>();

    for (const { r, c } of cleared) {
      const cell = this.board[r][c];
      const { x, z } = this.gridToWorld(r, c);
      sumX += x;
      sumZ += z;
      hitCount++;

      // Check orthogonal neighbors for wafer blockers
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (this.board[nr]?.[nc]?.kind === 'wafer') {
          waferBreaks.add(`${nr},${nc}`);
        }
      }

      if (cell.kind === 'wafer') {
        waferBreaks.add(`${r},${c}`);
        continue;
      }

      if (cell.frosting > 0) {
        cell.frosting -= 1;
        this.syncFrostMesh(r, c, cell.frosting);
        this.spawnDebris(x, 0.25, z, 0xbae6fd, 6);
        soundEngine.playFrostBreak();
        this.score += 75;
      }

      if (cell.candy) {
        const actor = this.actors.get(cell.candy.id);
        const colHex =
          cell.candy.color >= 0
            ? CANDY_PALETTE[cell.candy.color].hex
            : '#a855f7';
        this.spawnDebris(x, 0.45, z, colHex, this.combo >= 2 ? 12 : 8);
        if (actor) {
          this.candyRoot.remove(actor.mesh);
          this.actors.delete(cell.candy.id);
        }
        cell.candy = null;
      }
    }

    // Apply wafer breaks
    for (const key of waferBreaks) {
      const [wr, wc] = key.split(',').map(Number);
      this.board[wr][wc].kind = 'active';
      const wm = this.waferMeshes.get(key);
      if (wm) {
        this.boardRoot.remove(wm);
        this.waferMeshes.delete(key);
      }
      const { x, z } = this.gridToWorld(wr, wc);
      this.spawnDebris(x, 0.42, z, 0x92400e, 10);
      this.score += 120;
    }

    // Spawn newly created special candies
    for (const sp of spawns) {
      const cell = this.board[sp.coord.r][sp.coord.c];
      if (cell.kind !== 'active') continue;
      const newId = allocCandyId();
      cell.candy = { id: newId, color: sp.color, special: sp.special };
      const actor = this.spawnActor(newId, sp.color, sp.special, sp.coord.r, sp.coord.c, 0.25);
      actor.sy = 1.32;
      actor.sx = 0.78;
      actor.sz = 0.78;
    }

    // Combo label popup
    if (hitCount > 0) {
      const scr = this.projectToScreen(sumX / hitCount, 0.9, sumZ / hitCount);
      const label =
        this.combo >= 5
          ? 'Divine!'
          : this.combo === 4
          ? 'Sugar Rush!'
          : this.combo === 3
          ? 'Delicious!'
          : this.combo === 2
          ? 'Sweet!'
          : cleared.length >= 4
          ? 'Nice!'
          : `+${points}`;
      this.callbacks.onComboEvent(label, points, this.combo, scr.x, scr.y);
    }

    // Notify multiplayer server hook
    this.callbacks.onMoveScored?.(points, this.combo, cleared.length);
    this.emitHud();

    // Small pause before gravity drop for crisp readability
    this.schedule(() => this.applyGravityAndRefill(), 130);
  }

  private applyGravityAndRefill(): void {
    const size = this.level.size;
    let maxDrop = 0;

    for (let c = 0; c < size; c++) {
      // Compact active cells downward (skipping void and wafer obstacles)
      let writeR = size - 1;
      for (let r = size - 1; r >= 0; r--) {
        const cell = this.board[r][c];
        if (cell.kind !== 'active') {
          if (cell.kind === 'wafer') {
            writeR = r - 1;
          }
          continue;
        }
        while (writeR >= 0 && this.board[writeR][c].kind !== 'active') {
          writeR--;
        }
        if (cell.candy && writeR > r) {
          this.board[writeR][c].candy = cell.candy;
          cell.candy = null;
          const actor = this.actors.get(this.board[writeR][c].candy!.id);
          if (actor) {
            const { x, z } = this.gridToWorld(writeR, c);
            actor.r = writeR;
            actor.c = c;
            actor.targetX = x;
            actor.targetZ = z;
            actor.falling = true;
            maxDrop = Math.max(maxDrop, writeR - r);
          }
          writeR--;
        } else if (cell.candy) {
          writeR = r - 1;
        }
      }

      // Refill empty active slots from above the board
      let spawnRank = 0;
      for (let r = size - 1; r >= 0; r--) {
        const cell = this.board[r][c];
        if (cell.kind === 'active' && !cell.candy) {
          spawnRank++;
          const color = Math.floor(this.rng() * this.level.numColors);
          const id = allocCandyId();
          cell.candy = { id, color, special: 'none' };
          const dropH = 1.9 + spawnRank * 1.15;
          this.spawnActor(id, color, 'none', r, c, dropH);
          maxDrop = Math.max(maxDrop, spawnRank + 1);
        }
      }
    }

    const waitMs = Math.min(580, 260 + maxDrop * 48);
    this.schedule(() => {
      const nextMatches = findMatches(this.board);
      if (nextMatches.length > 0) {
        this.resolveMatches(nextMatches);
      } else {
        this.finishTurn();
      }
    }, waitMs);
  }

  private finishTurn(): void {
    this.busy = false;
    this.combo = 0;

    // Award a bonus shuffle/mallet when player hits huge combo
    if (this.maxCombo >= 5 && this.boosters.mallet < 3) {
      // Keep generous without inflating infinitely
    }

    // Check deadlock
    if (!findHintMove(this.board) && this.phase === 'playing') {
      this.performShuffle();
      return;
    }

    // Win / Loss conditions for non-multiplayer modes
    if (this.level.mode !== 'multiplayer' && this.phase === 'playing') {
      const frostingLeft = countFrosting(this.board);
      if (this.score >= this.level.targetScore && (frostingLeft === 0 || this.movesLeft === 0)) {
        this.phase = 'won';
        soundEngine.playWin();
        const ratio = this.score / Math.max(1, this.level.targetScore);
        const stars = ratio >= 1.75 ? 3 : ratio >= 1.3 ? 2 : 1;
        this.emitHud();
        this.callbacks.onGameEnd?.('won', this.score, this.maxCombo, stars);
        return;
      }
      if (this.movesLeft <= 0) {
        if (this.score >= this.level.targetScore) {
          this.phase = 'won';
          soundEngine.playWin();
          const stars = this.score >= this.level.targetScore * 1.5 ? 2 : 1;
          this.emitHud();
          this.callbacks.onGameEnd?.('won', this.score, this.maxCombo, stars);
        } else {
          this.phase = 'lost';
          soundEngine.playLose();
          this.emitHud();
          this.callbacks.onGameEnd?.('lost', this.score, this.maxCombo, 0);
        }
        return;
      }
    }

    this.emitHud();
  }

  private onPointerDown = (e: PointerEvent): void => {
    const coord = this.getCellFromEvent(e);
    if (!coord) return;
    this.dragStart = coord;
    this.dragStartPos = { x: e.clientX, y: e.clientY };
    this.handleCellPress(coord);
  };

  private onPointerMove = (e: PointerEvent): void => {
    const coord = this.getCellFromEvent(e);
    if (coord && this.board[coord.r]?.[coord.c]?.kind === 'active' && this.phase === 'playing') {
      const { x, z } = this.gridToWorld(coord.r, coord.c);
      this.hoverRing.position.set(x, 0.12, z);
      this.hoverRing.visible = true;
      this.renderer.domElement.style.cursor = this.activeBooster ? 'crosshair' : 'pointer';
    } else {
      this.hoverRing.visible = false;
      this.renderer.domElement.style.cursor = 'default';
    }

    // Drag/swipe gesture detection
    if (this.dragStart && !this.busy && !this.activeBooster && this.phase === 'playing') {
      const dx = e.clientX - this.dragStartPos.x;
      const dy = e.clientY - this.dragStartPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= 24) {
        let nr = this.dragStart.r;
        let nc = this.dragStart.c;
        if (Math.abs(dx) > Math.abs(dy)) nc += dx > 0 ? 1 : -1;
        else nr += dy > 0 ? 1 : -1;
        const start = this.dragStart;
        this.dragStart = null;
        if (
          nr >= 0 &&
          nr < this.level.size &&
          nc >= 0 &&
          nc < this.level.size &&
          this.board[nr][nc].kind === 'active'
        ) {
          this.selected = null;
          this.selectRing.visible = false;
          this.attemptSwap(start, { r: nr, c: nc });
        }
      }
    }
  };

  private onPointerUp = (): void => {
    this.dragStart = null;
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Update idle hint timer
    if (!this.busy && this.phase === 'playing') {
      this.idleSeconds += dt;
      if (this.idleSeconds > 5.5 && !this.hintPair) {
        this.hintPair = findHintMove(this.board);
      }
      if (this.hintPair) {
        const [a, b] = this.hintPair;
        const pa = this.gridToWorld(a.r, a.c);
        const pb = this.gridToWorld(b.r, b.c);
        const pulse = 0.94 + Math.sin(this.elapsed * 6.5) * 0.1;
        this.hintRingA.visible = true;
        this.hintRingB.visible = true;
        this.hintRingA.position.set(pa.x, 0.13, pa.z);
        this.hintRingB.position.set(pb.x, 0.13, pb.z);
        this.hintRingA.scale.setScalar(pulse);
        this.hintRingB.scale.setScalar(pulse);
      }
    }

    // Update swap interpolation animation
    if (this.swapAnim) {
      const sa = this.swapAnim;
      sa.t += dt;
      const u = Math.min(1, sa.t / sa.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      const pa = this.gridToWorld(sa.aCoord.r, sa.aCoord.c);
      const pb = this.gridToWorld(sa.bCoord.r, sa.bCoord.c);
      const arc = Math.sin(u * Math.PI) * 0.34;
      sa.a.x = pa.x + (pb.x - pa.x) * ease;
      sa.a.z = pa.z + (pb.z - pa.z) * ease;
      sa.a.y = sa.a.baseY + arc;
      sa.b.x = pb.x + (pa.x - pb.x) * ease;
      sa.b.z = pb.z + (pa.z - pb.z) * ease;
      sa.b.y = sa.b.baseY - arc * 0.35;
      sa.a.mesh.position.set(sa.a.x, sa.a.y, sa.a.z);
      sa.b.mesh.position.set(sa.b.x, sa.b.y, sa.b.z);

      if (u >= 1) {
        const done = sa;
        this.swapAnim = null;
        if (done.reverting) {
          done.a.targetX = pb.x;
          done.a.targetZ = pb.z;
          done.b.targetX = pa.x;
          done.b.targetZ = pa.z;
          this.busy = false;
        } else {
          this.finishSwap(done.aCoord, done.bCoord, done.a, done.b);
        }
      }
    }

    // Update candy actors with realistic gravity, restitution bounce & squash/stretch springs
    for (const actor of this.actors.values()) {
      const isSwapping =
        this.swapAnim && (this.swapAnim.a.id === actor.id || this.swapAnim.b.id === actor.id);
      if (!isSwapping) {
        actor.x = THREE.MathUtils.damp(actor.x, actor.targetX, 18, dt);
        actor.z = THREE.MathUtils.damp(actor.z, actor.targetZ, 18, dt);

        if (actor.falling || actor.y > actor.baseY + 0.004 || Math.abs(actor.vy) > 0.05) {
          actor.vy -= GRAVITY * dt;
          actor.y += actor.vy * dt;
          if (actor.y <= actor.baseY) {
            const impact = Math.abs(actor.vy);
            actor.y = actor.baseY;
            if (impact > 2.2) {
              actor.vy = impact * RESTITUTION;
              actor.sy = Math.max(0.74, 1 - impact * 0.025);
              actor.sx = 1 + (1 - actor.sy) * 0.6;
              actor.sz = actor.sx;
              soundEngine.playBounce(Math.min(1, impact / 12));
            } else {
              actor.vy = 0;
              actor.falling = false;
            }
          }
        }
        actor.mesh.position.set(actor.x, actor.y, actor.z);
      }

      // Spring recover squash-and-stretch
      const springForce = (1 - actor.sy) * 180;
      actor.svy += springForce * dt;
      actor.svy *= Math.exp(-12 * dt);
      actor.sy += actor.svy * dt;
      actor.sx = THREE.MathUtils.damp(actor.sx, 1, 14, dt);
      actor.sz = THREE.MathUtils.damp(actor.sz, 1, 14, dt);

      const isSelected =
        this.selected && this.selected.r === actor.r && this.selected.c === actor.c;
      const breath = isSelected
        ? 1.12 + Math.sin(this.elapsed * 9) * 0.05
        : 1.0;

      actor.mesh.scale.set(actor.sx * breath, actor.sy * breath, actor.sz * breath);

      // Smoothly tilt social media candy face toward camera depending on 3D vs Top view
      const tiltGroup = actor.mesh.getObjectByName('candyFaceTilt');
      if (tiltGroup) {
        const desiredTilt = this.viewMode === 'top' ? -Math.PI / 2 : -0.78;
        tiltGroup.rotation.x = THREE.MathUtils.damp(tiltGroup.rotation.x, desiredTilt, 8, dt);
      }

      // Gentle alive spin for color bombs and special rings
      if (actor.mesh.userData.isColorBomb) {
        actor.mesh.rotation.y += dt * 1.65;
      } else if (actor.mesh.userData.specialRing) {
        actor.mesh.userData.specialRing.rotation.z += dt * 2.2;
      } else if (isSelected) {
        actor.mesh.rotation.y = Math.sin(this.elapsed * 7) * 0.18;
      } else {
        actor.mesh.rotation.y = THREE.MathUtils.damp(
          actor.mesh.rotation.y,
          this.viewMode === 'top' ? 0 : Math.sin(this.elapsed * 1.1 + actor.wobblePhase) * 0.04,
          6,
          dt,
        );
      }
    }

    // Selection ring pulse
    if (this.selectRing.visible) {
      this.selectRing.scale.setScalar(1 + Math.sin(this.elapsed * 8) * 0.08);
    }

    // Update ballistic 3D debris particles
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const p = this.debris[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.fxRoot.remove(p.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      p.vy -= 22 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vy = Math.abs(p.vy) * 0.4;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade * 0.85);
    }

    // Update laser beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.fxRoot.remove(b.mesh);
        this.beams.splice(i, 1);
        continue;
      }
      const f = 1 - b.life / b.maxLife;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = f;
      b.mesh.scale.y = f * 2.2;
      b.mesh.scale.z = f * 2.2;
    }

    // Update bomb shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.life += dt;
      if (w.life >= w.maxLife) {
        this.fxRoot.remove(w.mesh);
        this.waves.splice(i, 1);
        continue;
      }
      const u = w.life / w.maxLife;
      w.mesh.scale.setScalar(1 + u * 4.2);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - u;
    }

    // Ambient floating background candy rings
    for (const child of this.decorRoot.children) {
      if (typeof child.userData.floatBase === 'number') {
        child.position.y =
          child.userData.floatBase + Math.sin(this.elapsed * 0.7 + child.userData.floatOffset) * 0.55;
        child.rotation.x += dt * 0.25;
        child.rotation.y += dt * 0.35;
      }
    }

    // Smooth camera orbit tilt, view mode (3D vs Top) & micro-shake
    this.userYaw = THREE.MathUtils.damp(this.userYaw, this.targetYaw, 6, dt);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
    const sx = (Math.random() - 0.5) * this.cameraShake;
    const sy = (Math.random() - 0.5) * this.cameraShake;
    const desiredCamX =
      this.viewMode === 'top'
        ? 0
        : Math.sin(this.userYaw) * Math.hypot(this.baseCamPos.x, this.baseCamPos.z);
    const desiredCamY = this.viewMode === 'top' ? 13.8 * (this.level.size / 8) + 0.8 : this.baseCamPos.y;
    const desiredCamZ =
      this.viewMode === 'top'
        ? 0.05
        : Math.cos(this.userYaw) * Math.hypot(this.baseCamPos.x, this.baseCamPos.z);
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamX, 7, dt) + sx;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamY, 7, dt) + sy;
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamZ, 7, dt);
    const desiredLookZ = this.viewMode === 'top' ? -0.45 : this.lookTarget.z;
    this.camera.lookAt(0, this.viewMode === 'top' ? 0 : this.lookTarget.y, desiredLookZ);

    this.renderer.render(this.scene, this.camera);
    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    this.clearTimeouts();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    this.assets.dispose();
    this.geoms.dispose();
    this.debrisGeom.dispose();
    this.beamGeom.dispose();
    this.waveGeom.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
