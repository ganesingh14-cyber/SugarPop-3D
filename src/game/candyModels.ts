import * as THREE from 'three';
import { CANDY_PALETTE, SpecialKind } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Razor-sharp 512x512 high-contrast social media candy emblem textures (NO milky fog or hazy blur)
function makeCrystalCandyTexture(
  shape: (typeof CANDY_PALETTE)[number]['shape'],
  maxAniso: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  // Saturated, crystal-clear candy base gradient
  if (shape === 'youtube') {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#ff2d20');
    g.addColorStop(0.55, '#e60000');
    g.addColorStop(1, '#990000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else if (shape === 'instagram') {
    const g = ctx.createLinearGradient(40, 472, 472, 40);
    g.addColorStop(0.0, '#ffd600');
    g.addColorStop(0.28, '#ff6a00');
    g.addColorStop(0.55, '#ee1d74');
    g.addColorStop(0.82, '#8b1ec4');
    g.addColorStop(1.0, '#3b4cca');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else if (shape === 'snapchat') {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#fff500');
    g.addColorStop(0.7, '#ffd400');
    g.addColorStop(1, '#e0a800');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else if (shape === 'whatsapp') {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#2ce66b');
    g.addColorStop(0.6, '#15b84f');
    g.addColorStop(1, '#0b7a32');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else if (shape === 'facebook') {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#2b8aff');
    g.addColorStop(0.6, '#1877f2');
    g.addColorStop(1, '#0a48a8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  } else {
    const g = ctx.createLinearGradient(0, 0, 512, 512);
    g.addColorStop(0, '#27272e');
    g.addColorStop(0.6, '#111116');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }

  // Crisp subtle inner edge stroke so icon silhouette stays razor sharp at any angle
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, 232, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp vector-clean brand symbol (ZERO blurry shadows!)
  if (shape === 'youtube') {
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, 102, 154, 308, 204, 58);
    ctx.fill();
    ctx.fillStyle = '#d90404';
    ctx.beginPath();
    ctx.moveTo(216, 198);
    ctx.lineTo(324, 256);
    ctx.lineTo(216, 314);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'instagram') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 34;
    drawRoundedRect(ctx, 118, 118, 276, 276, 78);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(336, 176, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'snapchat') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 18;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(256, 104);
    ctx.bezierCurveTo(176, 104, 160, 170, 164, 226);
    ctx.lineTo(132, 240);
    ctx.quadraticCurveTo(122, 250, 134, 260);
    ctx.lineTo(166, 272);
    ctx.quadraticCurveTo(148, 314, 110, 328);
    ctx.quadraticCurveTo(122, 352, 170, 352);
    ctx.quadraticCurveTo(184, 384, 220, 376);
    ctx.quadraticCurveTo(256, 404, 292, 376);
    ctx.quadraticCurveTo(328, 384, 342, 352);
    ctx.quadraticCurveTo(390, 352, 402, 328);
    ctx.quadraticCurveTo(364, 314, 346, 272);
    ctx.lineTo(378, 260);
    ctx.quadraticCurveTo(390, 250, 380, 240);
    ctx.lineTo(348, 226);
    ctx.bezierCurveTo(352, 170, 336, 104, 256, 104);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (shape === 'whatsapp') {
    // Bold crisp green-ring chat icon + classic phone handset
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 34;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy - 10, 126, 0.72 * Math.PI, 2.38 * Math.PI);
    ctx.lineTo(132, 386);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(192, 198);
    ctx.quadraticCurveTo(182, 222, 212, 264);
    ctx.quadraticCurveTo(246, 308, 294, 320);
    ctx.quadraticCurveTo(318, 324, 326, 300);
    ctx.lineTo(332, 282);
    ctx.quadraticCurveTo(334, 270, 322, 264);
    ctx.lineTo(292, 252);
    ctx.quadraticCurveTo(282, 248, 274, 256);
    ctx.lineTo(264, 266);
    ctx.quadraticCurveTo(244, 256, 232, 236);
    ctx.lineTo(242, 224);
    ctx.quadraticCurveTo(250, 216, 246, 206);
    ctx.lineTo(234, 176);
    ctx.quadraticCurveTo(228, 164, 214, 168);
    ctx.lineTo(196, 176);
    ctx.closePath();
    ctx.fill();
  } else if (shape === 'facebook') {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 358px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('f', 278, 418);
  } else {
    // Bold sharp white X mark
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(126, 114);
    ctx.lineTo(198, 114);
    ctx.lineTo(386, 398);
    ctx.lineTo(314, 398);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 34;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(366, 116);
    ctx.lineTo(144, 396);
    ctx.stroke();
  }

  // Tiny clean jewel corner highlight (keeps center 100% sharp and clear!)
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(158, 92, 42, 16, -0.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 16, 64, 64, 60);
  g.addColorStop(0, 'rgba(30,16,40,0.45)');
  g.addColorStop(0.65, 'rgba(30,16,40,0.16)');
  g.addColorStop(1, 'rgba(30,16,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export interface ProceduralAssets {
  frostTex: THREE.CanvasTexture;
  waferTex: THREE.CanvasTexture;
  peppermintTex: THREE.CanvasTexture;
  skyTexLight: THREE.CanvasTexture;
  skyTexDark: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  boardTileLight: THREE.MeshStandardMaterial;
  boardTileDark: THREE.MeshStandardMaterial;
  trayTrimMat: THREE.MeshPhysicalMaterial;
  trayBaseMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshPhysicalMaterial;
  silverMat: THREE.MeshPhysicalMaterial;
  whiteGlossMat: THREE.MeshPhysicalMaterial;
  frostMat1: THREE.MeshPhysicalMaterial;
  frostMat2: THREE.MeshPhysicalMaterial;
  waferMat: THREE.MeshStandardMaterial;
  candyMats: THREE.MeshStandardMaterial[];
  socialFaceMats: THREE.MeshBasicMaterial[];
  sugarRimMats: THREE.MeshStandardMaterial[];
  chocolateMat: THREE.MeshPhysicalMaterial;
  applyTheme: (dark: boolean) => void;
  dispose: () => void;
}

export function createProceduralAssets(renderer: THREE.WebGLRenderer): ProceduralAssets {
  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Frosting texture
  const [fc, fctx] = makeCanvas(256, 256);
  fctx.fillStyle = '#e0f2fe';
  fctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 8 + Math.random() * 24;
    const g = fctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(186,230,253,0)');
    fctx.fillStyle = g;
    fctx.beginPath();
    fctx.arc(x, y, r, 0, Math.PI * 2);
    fctx.fill();
  }
  const frostTex = track(new THREE.CanvasTexture(fc));
  frostTex.colorSpace = THREE.SRGBColorSpace;
  frostTex.anisotropy = maxAniso;

  // Chocolate wafer lattice texture
  const [wc, wctx] = makeCanvas(256, 256);
  wctx.fillStyle = '#6b3a1f';
  wctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      wctx.fillStyle = '#824727';
      wctx.fillRect(x + 3, y + 3, 26, 26);
      wctx.fillStyle = '#4e2713';
      wctx.fillRect(x + 6, y + 6, 20, 20);
      wctx.fillStyle = '#9a5832';
      wctx.fillRect(x + 6, y + 6, 20, 4);
      wctx.fillRect(x + 6, y + 6, 4, 20);
    }
  }
  const waferTex = track(new THREE.CanvasTexture(wc));
  waferTex.colorSpace = THREE.SRGBColorSpace;
  waferTex.anisotropy = maxAniso;

  // Peppermint swirl texture
  const [pc, pctx] = makeCanvas(256, 256);
  pctx.fillStyle = '#fff5f7';
  pctx.fillRect(0, 0, 256, 256);
  pctx.strokeStyle = '#f43f5e';
  pctx.lineWidth = 30;
  for (let i = -256; i < 512; i += 64) {
    pctx.beginPath();
    pctx.moveTo(i, 0);
    pctx.lineTo(i + 256, 256);
    pctx.stroke();
  }
  const peppermintTex = track(new THREE.CanvasTexture(pc));
  peppermintTex.colorSpace = THREE.SRGBColorSpace;
  peppermintTex.wrapS = THREE.RepeatWrapping;
  peppermintTex.wrapT = THREE.RepeatWrapping;
  peppermintTex.anisotropy = maxAniso;

  // Light Mode crisp sky dome
  const [skyLC, skyLCtx] = makeCanvas(512, 512);
  const gL = skyLCtx.createLinearGradient(0, 0, 0, 512);
  gL.addColorStop(0.0, '#bae6fd');
  gL.addColorStop(0.45, '#f5d0fe');
  gL.addColorStop(0.72, '#ffe4e6');
  gL.addColorStop(1.0, '#fef3c7');
  skyLCtx.fillStyle = gL;
  skyLCtx.fillRect(0, 0, 512, 512);
  const skyTexLight = track(new THREE.CanvasTexture(skyLC));
  skyTexLight.colorSpace = THREE.SRGBColorSpace;

  // Dark Mode midnight arcade sky dome
  const [skyDC, skyDCtx] = makeCanvas(512, 512);
  const gD = skyDCtx.createLinearGradient(0, 0, 0, 512);
  gD.addColorStop(0.0, '#090717');
  gD.addColorStop(0.45, '#191233');
  gD.addColorStop(0.76, '#26143f');
  gD.addColorStop(1.0, '#130e24');
  skyDCtx.fillStyle = gD;
  skyDCtx.fillRect(0, 0, 512, 512);
  const skyTexDark = track(new THREE.CanvasTexture(skyDC));
  skyTexDark.colorSpace = THREE.SRGBColorSpace;

  const contactShadowTex = track(makeContactShadowTexture());

  const boardTileLight = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.04 }),
  );
  const boardTileDark = track(
    new THREE.MeshStandardMaterial({ color: 0xf1d5eb, roughness: 0.48, metalness: 0.04 }),
  );
  const trayTrimMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdb2777,
      roughness: 0.16,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const trayBaseMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffe4ef, roughness: 0.36, metalness: 0.05 }),
  );
  const goldMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbbf24,
      metalness: 0.9,
      roughness: 0.16,
      clearcoat: 0.9,
    }),
  );
  const silverMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 0.9,
    }),
  );
  const whiteGlossMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 1.0,
    }),
  );
  const frostMat1 = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      map: frostTex,
      roughness: 0.22,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const frostMat2 = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      map: frostTex,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
    }),
  );
  const waferMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb4724a,
      map: waferTex,
      roughness: 0.68,
      metalness: 0.04,
    }),
  );
  const chocolateMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b1a09,
      roughness: 0.18,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
  );

  // Clean rich candy side body materials (fog: false so colors never wash out!)
  const candyMats = CANDY_PALETTE.map((spec) =>
    track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.hex),
        roughness: 0.22,
        metalness: 0.08,
        fog: false,
      }),
    ),
  );

  // High-contrast beveled dark/brand border rim separating every candy sharply from the board
  const sugarRimMats = CANDY_PALETTE.map((spec) =>
    track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.darkHex),
        roughness: 0.24,
        metalness: 0.18,
        fog: false,
      }),
    ),
  );

  // Crystal-clear unwashed icon face decal (MeshBasicMaterial with toneMapped: false for 100% HD clarity!)
  const socialFaceMats = CANDY_PALETTE.map((spec) => {
    const tex = track(makeCrystalCandyTexture(spec.shape, maxAniso));
    return track(
      new THREE.MeshBasicMaterial({
        map: tex,
        toneMapped: false,
        fog: false,
      }),
    );
  });

  const applyTheme = (dark: boolean) => {
    if (dark) {
      boardTileLight.color.setHex(0x282144);
      boardTileDark.color.setHex(0x1c1733);
      trayBaseMat.color.setHex(0x141026);
      trayTrimMat.color.setHex(0xf43f5e);
    } else {
      boardTileLight.color.setHex(0xffffff);
      boardTileDark.color.setHex(0xf1d5eb);
      trayBaseMat.color.setHex(0xffe4ef);
      trayTrimMat.color.setHex(0xdb2777);
    }
  };

  return {
    frostTex,
    waferTex,
    peppermintTex,
    skyTexLight,
    skyTexDark,
    contactShadowTex,
    boardTileLight,
    boardTileDark,
    trayTrimMat,
    trayBaseMat,
    goldMat,
    silverMat,
    whiteGlossMat,
    frostMat1,
    frostMat2,
    waferMat,
    candyMats,
    socialFaceMats,
    sugarRimMats,
    chocolateMat,
    applyTheme,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface SharedCandyGeoms {
  cushionDrop: THREE.LatheGeometry;
  candyRim: THREE.TorusGeometry;
  domeFace: THREE.CircleGeometry;
  glossBead: THREE.SphereGeometry;
  bandRing: THREE.TorusGeometry;
  chevronCone: THREE.ConeGeometry;
  bombCore: THREE.SphereGeometry;
  ribbonBox: THREE.BoxGeometry;
  waferBlock: THREE.BoxGeometry;
  frostSlab: THREE.BoxGeometry;
  shadowPlane: THREE.PlaneGeometry;
  dispose: () => void;
}

export function createSharedCandyGeoms(): SharedCandyGeoms {
  // Plump rounded-medallion candy body (smooth lathe curve)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.2),
    new THREE.Vector2(0.3, -0.19),
    new THREE.Vector2(0.43, -0.12),
    new THREE.Vector2(0.47, 0.0),
    new THREE.Vector2(0.45, 0.12),
    new THREE.Vector2(0.41, 0.19),
    new THREE.Vector2(0.0, 0.2),
  ];
  const cushionDrop = new THREE.LatheGeometry(profile, 36);
  cushionDrop.rotateX(Math.PI / 2);

  // Crisp glossy bevel rim around medallion edge
  const candyRim = new THREE.TorusGeometry(0.422, 0.042, 12, 36);

  // Large crystal-clear circular emblem face
  const domeFace = new THREE.CircleGeometry(0.402, 36);

  const glossBead = new THREE.SphereGeometry(0.068, 12, 10);
  const bandRing = new THREE.TorusGeometry(0.45, 0.052, 10, 28);
  const chevronCone = new THREE.ConeGeometry(0.115, 0.24, 8);
  const bombCore = new THREE.SphereGeometry(0.4, 26, 20);
  const ribbonBox = new THREE.BoxGeometry(0.92, 0.24, 0.1);
  const waferBlock = new THREE.BoxGeometry(0.88, 0.62, 0.88);
  const frostSlab = new THREE.BoxGeometry(0.92, 0.16, 0.92);
  const shadowPlane = new THREE.PlaneGeometry(0.96, 0.96);

  const list = [
    cushionDrop,
    candyRim,
    domeFace,
    glossBead,
    bandRing,
    chevronCone,
    bombCore,
    ribbonBox,
    waferBlock,
    frostSlab,
    shadowPlane,
  ];

  return {
    cushionDrop,
    candyRim,
    domeFace,
    glossBead,
    bandRing,
    chevronCone,
    bombCore,
    ribbonBox,
    waferBlock,
    frostSlab,
    shadowPlane,
    dispose: () => {
      for (const g of list) g.dispose();
    },
  };
}

// Build crisp, clear Candy Crush-style 3D social media icon candy medallion
export function buildCandyMesh(
  color: number,
  special: SpecialKind,
  assets: ProceduralAssets,
  geoms: SharedCandyGeoms,
): THREE.Group {
  const group = new THREE.Group();

  // Contact shadow disc grounded under every candy piece
  const shMat = new THREE.MeshBasicMaterial({
    map: assets.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const shadowDisc = new THREE.Mesh(geoms.shadowPlane, shMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = -0.34;
  group.add(shadowDisc);

  if (special === 'color-bomb') {
    const core = new THREE.Mesh(geoms.bombCore, assets.chocolateMat);
    core.castShadow = true;
    core.receiveShadow = true;
    group.add(core);

    const collar = new THREE.Mesh(geoms.bandRing, assets.goldMat);
    collar.scale.set(0.84, 0.84, 0.55);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.15;
    group.add(collar);

    const sprinklePositions: [number, number, number][] = [
      [0.36, 0.16, 0.0],
      [-0.36, 0.16, 0.0],
      [0.0, 0.16, 0.36],
      [0.0, 0.16, -0.36],
      [0.26, -0.1, 0.26],
      [-0.26, -0.1, 0.26],
      [0.26, -0.1, -0.26],
      [-0.26, -0.1, -0.26],
      [0.0, 0.39, 0.0],
    ];
    sprinklePositions.forEach(([x, y, z], i) => {
      const m = new THREE.Mesh(geoms.glossBead, assets.candyMats[i % assets.candyMats.length]);
      m.position.set(x, y, z);
      m.scale.setScalar(i === 8 ? 1.35 : 1.0);
      group.add(m);
    });
    group.userData.isColorBomb = true;
    return group;
  }

  const cIdx = Math.max(0, Math.min(CANDY_PALETTE.length - 1, color));
  const bodyMat = assets.candyMats[cIdx];
  const rimMat = assets.sugarRimMats[cIdx];
  const faceMat = assets.socialFaceMats[cIdx];

  // Inner group tilted toward camera (updated smoothly when switching 3D / Top view!)
  const candy = new THREE.Group();
  candy.name = 'candyFaceTilt';
  candy.rotation.x = -0.78;

  // 1. Thick rounded hard-candy cushion body
  const body = new THREE.Mesh(geoms.cushionDrop, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  candy.add(body);

  // 2. High-contrast bevel border rim separating piece sharply
  const rim = new THREE.Mesh(geoms.candyRim, rimMat);
  rim.position.z = 0.12;
  candy.add(rim);

  // 3. Razor-sharp HD social media emblem decal (sits cleanly above cushion surface)
  const face = new THREE.Mesh(geoms.domeFace, faceMat);
  face.position.z = 0.215;
  candy.add(face);

  group.add(candy);

  // Special power-up ornaments (Striped & Wrapped Bomb)
  if (special === 'striped-h' || special === 'striped-v') {
    const isH = special === 'striped-h';
    const band = new THREE.Mesh(geoms.bandRing, assets.silverMat);
    band.rotation.x = isH ? 0 : Math.PI / 2;
    band.rotation.y = isH ? Math.PI / 2 : 0;
    band.scale.set(1.06, 1.06, 0.72);
    group.add(band);

    const arrowA = new THREE.Mesh(geoms.chevronCone, assets.goldMat);
    const arrowB = new THREE.Mesh(geoms.chevronCone, assets.goldMat);
    if (isH) {
      arrowA.position.set(0.49, 0.08, 0);
      arrowA.rotation.z = -Math.PI / 2;
      arrowB.position.set(-0.49, 0.08, 0);
      arrowB.rotation.z = Math.PI / 2;
    } else {
      arrowA.position.set(0, 0.12, 0.49);
      arrowA.rotation.x = Math.PI / 2;
      arrowB.position.set(0, 0.12, -0.49);
      arrowB.rotation.x = -Math.PI / 2;
    }
    group.add(arrowA, arrowB);
    group.userData.specialRing = band;
  } else if (special === 'wrapped') {
    const ribA = new THREE.Mesh(geoms.ribbonBox, assets.goldMat);
    const ribB = new THREE.Mesh(geoms.ribbonBox, assets.goldMat);
    ribB.rotation.y = Math.PI / 2;
    const ring = new THREE.Mesh(geoms.bandRing, assets.silverMat);
    ring.scale.set(1.08, 1.08, 0.72);
    ring.rotation.x = Math.PI / 2;
    group.add(ribA, ribB, ring);
    group.userData.specialRing = ring;
  }

  return group;
}
