import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import gsap from 'gsap';
import { CONCERT_CONFIG } from '../config/concert.config';
import { VENUE_DIMENSIONS } from '../data/seating.data';

interface VisualizerParticle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  hueOffset: number;
}

// Paleta oficial "Estadio Cantina 360": Rojo Carmesí Terciopelo, Dorado Champán y Blanco Marfil
const SPOTLIGHT_360_CONFIGS = [
  { x: -3.4, z: 5.8, dirX: -0.28, dirZ: 0.48, showColor: '#dc1c26', phase: 0.0 },
  { x: 3.4, z: 5.8, dirX: 0.28, dirZ: 0.48, showColor: '#f3cb78', phase: 1.0 },
  { x: -3.4, z: -5.8, dirX: -0.28, dirZ: -0.48, showColor: '#f3cb78', phase: 2.1 },
  { x: 3.4, z: -5.8, dirX: 0.28, dirZ: -0.48, showColor: '#b80d1a', phase: 3.1 },
  { x: -5.8, z: -3.0, dirX: -0.52, dirZ: -0.15, showColor: '#dc1c26', phase: 4.0 },
  { x: -5.8, z: 3.0, dirX: -0.52, dirZ: 0.15, showColor: '#fff1d0', phase: 4.9 },
  { x: 5.8, z: -3.0, dirX: 0.52, dirZ: -0.15, showColor: '#f3cb78', phase: 5.5 },
  { x: 5.8, z: 3.0, dirX: 0.52, dirZ: 0.15, showColor: '#c8141f', phase: 6.1 },
] as const;

const SKY_TRACKER_CONFIGS = [
  { x: -6.4, z: -6.4, color: '#dc1c26', phase: 0.2, tiltX: -0.18, tiltZ: 0.22 },
  { x: 6.4, z: -6.4, color: '#f3cb78', phase: 1.7, tiltX: -0.18, tiltZ: -0.22 },
  { x: -6.4, z: 6.4, color: '#f3cb78', phase: 3.2, tiltX: 0.18, tiltZ: 0.22 },
  { x: 6.4, z: 6.4, color: '#c8141f', phase: 4.7, tiltX: 0.18, tiltZ: -0.22 },
] as const;

function createBeamMaterial(colorHex: string, doubleSide = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.035 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        float verticalFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        vec3 viewDir = normalize(vViewPosition);
        float edgeSoftness = pow(abs(dot(vNormal, viewDir)), 1.65);
        float alpha = verticalFade * edgeSoftness * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export interface StageScreenSpec {
  id: 'south' | 'north' | 'west' | 'east';
  worldPos: [number, number, number];
  rotY: number;
  normal: [number, number, number];
  hasAudio: boolean;
}

export class OpenAirStageController {
  readonly group = new THREE.Group();

  // Coordenadas exactas en mundo de las 4 pantallas LED 360° sincronizadas con VENUE_DIMENSIONS.stageCenter
  static readonly YOUTUBE_SCREEN_WIDTH = 10.6;
  static readonly YOUTUBE_SCREEN_HEIGHT = 4.6;
  static readonly YOUTUBE_SCREENS: StageScreenSpec[] = [
    {
      id: 'south',
      worldPos: [VENUE_DIMENSIONS.stageCenter[0], 9.2, VENUE_DIMENSIONS.stageCenter[2] + 6.05],
      rotY: 0,
      normal: [0, 0, 1],
      hasAudio: true,
    },
    {
      id: 'north',
      worldPos: [VENUE_DIMENSIONS.stageCenter[0], 9.2, VENUE_DIMENSIONS.stageCenter[2] - 6.05],
      rotY: Math.PI,
      normal: [0, 0, -1],
      hasAudio: false,
    },
    {
      id: 'west',
      worldPos: [VENUE_DIMENSIONS.stageCenter[0] - 6.05, 9.2, VENUE_DIMENSIONS.stageCenter[2]],
      rotY: -Math.PI / 2,
      normal: [-1, 0, 0],
      hasAudio: false,
    },
    {
      id: 'east',
      worldPos: [VENUE_DIMENSIONS.stageCenter[0] + 6.05, 9.2, VENUE_DIMENSIONS.stageCenter[2]],
      rotY: Math.PI / 2,
      normal: [1, 0, 0],
      hasAudio: false,
    },
  ];

  private readonly showIntensity = { value: 0 };
  private readonly beamGroups: THREE.Group[] = [];
  private readonly beamMaterials: THREE.ShaderMaterial[] = [];
  private readonly skyBeamGroups: THREE.Group[] = [];
  private readonly skyBeamMaterials: THREE.ShaderMaterial[] = [];

  private readonly centerBounceLight: THREE.PointLight;
  private readonly ledStripMat: THREE.MeshStandardMaterial;
  private readonly micAuraMat: THREE.MeshBasicMaterial;
  private readonly allScreenPlanes: THREE.Mesh[] = [];
  private readonly canvasScreenMat: THREE.MeshBasicMaterial;
  private readonly youtubeCutoutMat: THREE.ShaderMaterial;

  // Video nativo en WebGL (VideoTexture compartida en las 4 pantallas con carga bajo demanda al pulsar Simular Show)
  private videoElement: HTMLVideoElement | null = null;
  private videoTexture: THREE.VideoTexture | null = null;
  private videoScreenMat: THREE.MeshBasicMaterial | null = null;
  private videoReady = false;
  private isShowEnabled = false;
  private isVideoMuted = false;
  private activeObjectUrl: string | null = null;
  private pendingVideoUrl: string | null = null;
  private pendingVideoIsObjectUrl = false;

  // Artista Luis Vega en el centro del escenario (aparece solo en "Simular Show")
  private readonly performerRoot = new THREE.Group();
  private readonly performerBillboard = new THREE.Group();
  private readonly performerSpriteMat: THREE.MeshBasicMaterial;
  private readonly performerSpotMat: THREE.ShaderMaterial;
  private readonly activeSpotConfigs: ReadonlyArray<(typeof SPOTLIGHT_360_CONFIGS)[number]>;
  private readonly isMobile: boolean;
  private performerTexture: THREE.CanvasTexture | null = null;
  private performerSpriteMesh: THREE.Mesh | null = null;
  private readonly performerAnim = { opacity: 0, scale: 0.01, liftY: -0.9 };
  private readonly stageWorldPos = new THREE.Vector3();

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly canvasTexture: THREE.CanvasTexture;
  private readonly particles: VisualizerParticle[];
  private lastDrawTime = -1;

  private readonly colorA = new THREE.Color();
  private readonly colorB = new THREE.Color();
  private readonly colorBlend = new THREE.Color();
  private readonly idleWarm = new THREE.Color('#e6bd70');
  private readonly baseGold = new THREE.Color('#e8bd68');

  constructor(isMobile = false) {
    this.isMobile = isMobile;
    this.activeSpotConfigs = isMobile
      ? SPOTLIGHT_360_CONFIGS.filter((_, idx) => idx % 2 === 0)
      : SPOTLIGHT_360_CONFIGS;

    const [cx, , cz] = VENUE_DIMENSIONS.stageCenter;
    const { stageHeight, stageSize } = VENUE_DIMENSIONS;

    this.group.position.set(cx, 0, cz);

    // 1. Visualizer Canvas (1024×448 Full HD en PC, 512×224 ligero en móvil)
    this.canvas = document.createElement('canvas');
    this.canvas.width = isMobile ? 512 : 1024;
    this.canvas.height = isMobile ? 224 : 448;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Could not init 2D context for stage screen');
    this.ctx = context;

    this.canvasTexture = new THREE.CanvasTexture(this.canvas);
    this.canvasTexture.colorSpace = THREE.SRGBColorSpace;
    this.canvasTexture.minFilter = THREE.LinearFilter;
    this.canvasTexture.magFilter = THREE.LinearFilter;

    this.particles = Array.from({ length: 64 }, (_, i) => ({
      angle: (i / 64) * Math.PI * 2,
      radius: 0.15 + ((i * 37) % 100) / 115,
      speed: 0.18 + ((i * 17) % 10) * 0.035,
      size: 1.2 + (i % 4) * 0.9,
      hueOffset: (i * 29) % 70,
    }));
    this.drawVisualizer(0, 0, 0);
    this.canvasTexture.needsUpdate = true;

    // 2. Tarima cuadrada elevada negra obsidiana 360° (13.6m × 13.6m)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(stageSize, stageHeight, stageSize),
      new THREE.MeshStandardMaterial({ color: '#0e1017', roughness: 0.42, metalness: 0.46 })
    );
    deck.position.y = stageHeight / 2;
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.group.add(deck);

    const deckTop = new THREE.Mesh(
      new THREE.BoxGeometry(stageSize - 0.2, 0.04, stageSize - 0.2),
      new THREE.MeshStandardMaterial({ color: '#08090f', roughness: 0.18, metalness: 0.65 })
    );
    deckTop.position.y = stageHeight + 0.02;
    deckTop.receiveShadow = true;
    this.group.add(deckTop);

    // Borde LED dorado en los 4 lados de la tarima
    this.ledStripMat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#f59e0b',
      emissiveIntensity: 1.75,
      toneMapped: false,
    });
    const half = stageSize / 2 + 0.03;
    const ledEdges: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
      { pos: [0, stageHeight - 0.04, half], size: [stageSize + 0.08, 0.1, 0.08] },
      { pos: [0, stageHeight - 0.04, -half], size: [stageSize + 0.08, 0.1, 0.08] },
      { pos: [half, stageHeight - 0.04, 0], size: [0.08, 0.1, stageSize + 0.08] },
      { pos: [-half, stageHeight - 0.04, 0], size: [0.08, 0.1, stageSize + 0.08] },
    ];
    for (const edge of ledEdges) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...edge.size), this.ledStripMat);
      m.position.set(...edge.pos);
      this.group.add(m);
    }

    // 3. Estructura monumental 360° de acero negro fusionada en 1 solo draw call (ahorra 51 draw calls)
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#131620',
      roughness: 0.38,
      metalness: 0.88,
    });
    const steelParts: THREE.BufferGeometry[] = [];
    const towerOffset = 6.4;
    const towerH = 14.2;
    const corners: [number, number][] = [
      [-towerOffset, -towerOffset],
      [towerOffset, -towerOffset],
      [-towerOffset, towerOffset],
      [towerOffset, towerOffset],
    ];

    for (const [tx, tz] of corners) {
      for (const ox of [-0.42, 0.42]) {
        for (const oz of [-0.42, 0.42]) {
          const post = new THREE.BoxGeometry(0.14, towerH, 0.14);
          post.translate(tx + ox, towerH / 2, tz + oz);
          steelParts.push(post);
        }
      }
      for (let h = 2.4; h <= towerH; h += 2.0) {
        const ring = new THREE.BoxGeometry(0.98, 0.11, 0.98);
        ring.translate(tx, h, tz);
        steelParts.push(ring);
      }
    }

    const outerSpan = towerOffset * 2 + 0.85;
    const outerBeams: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
      { pos: [0, 13.7, towerOffset], size: [outerSpan, 1.0, 0.78] },
      { pos: [0, 13.7, -towerOffset], size: [outerSpan, 1.0, 0.78] },
      { pos: [-towerOffset, 13.7, 0], size: [0.78, 1.0, outerSpan] },
      { pos: [towerOffset, 13.7, 0], size: [0.78, 1.0, outerSpan] },
    ];
    for (const b of outerBeams) {
      const g = new THREE.BoxGeometry(...b.size);
      g.translate(...b.pos);
      steelParts.push(g);
    }

    const innerOffset = 3.35;
    const innerSpan = innerOffset * 2 + 0.55;
    const innerBeams: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
      { pos: [0, 13.7, innerOffset], size: [innerSpan, 0.75, 0.55] },
      { pos: [0, 13.7, -innerOffset], size: [innerSpan, 0.75, 0.55] },
      { pos: [-innerOffset, 13.7, 0], size: [0.55, 0.75, innerSpan] },
      { pos: [innerOffset, 13.7, 0], size: [0.55, 0.75, innerSpan] },
      { pos: [-innerOffset, 13.7, 0], size: [0.38, 0.65, outerSpan - 0.7] },
      { pos: [innerOffset, 13.7, 0], size: [0.38, 0.65, outerSpan - 0.7] },
      { pos: [0, 13.7, -innerOffset], size: [outerSpan - 0.7, 0.65, 0.38] },
      { pos: [0, 13.7, innerOffset], size: [outerSpan - 0.7, 0.65, 0.38] },
    ];
    for (const b of innerBeams) {
      const g = new THREE.BoxGeometry(...b.size);
      g.translate(...b.pos);
      steelParts.push(g);
    }

    const mergedStageSteel = mergeGeometries(steelParts, false);
    steelParts.forEach((g) => g.dispose());
    if (mergedStageSteel) {
      this.group.add(new THREE.Mesh(mergedStageSteel, steelMat));
    }

    // 4. 4 Pantallas LED suspendidas 360° (10.6m × 4.6m en y = 9.2m)
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#0b0c12',
      roughness: 0.4,
      metalness: 0.78,
    });
    this.canvasScreenMat = new THREE.MeshBasicMaterial({
      map: this.canvasTexture,
      toneMapped: false,
    });
    this.youtubeCutoutMat = new THREE.ShaderMaterial({
      depthWrite: true,
      depthTest: true,
      blending: THREE.NoBlending,
      transparent: false,
      vertexShader: `
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
        }
      `,
    });

    const sw = OpenAirStageController.YOUTUBE_SCREEN_WIDTH;
    const sh = OpenAirStageController.YOUTUBE_SCREEN_HEIGHT;
    const screenY = 9.2;

    // 4 caras LED 360° (Sur, Norte, Oeste y Este), todas preparadas para cutout de YouTube en Modo Show
    const faces: Array<{ pos: [number, number, number]; rotY: number }> = [
      { pos: [0, screenY, 6.05], rotY: 0 },
      { pos: [0, screenY, -6.05], rotY: Math.PI },
      { pos: [-6.05, screenY, 0], rotY: -Math.PI / 2 },
      { pos: [6.05, screenY, 0], rotY: Math.PI / 2 },
    ];
    for (const face of faces) {
      const fGroup = new THREE.Group();
      fGroup.position.set(...face.pos);
      fGroup.rotation.y = face.rotY;

      const frame = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.45, sh + 0.45, 0.3), frameMat);
      frame.position.z = -0.18;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), this.canvasScreenMat);
      this.allScreenPlanes.push(plane);
      fGroup.add(frame, plane);
      this.group.add(fGroup);
    }

    // 5. 4 Clusters Line-Array suspendidos fusionados en 1 solo draw call (ahorra 35 draw calls)
    const speakerMat = new THREE.MeshStandardMaterial({
      color: '#14161e',
      roughness: 0.65,
      metalness: 0.45,
    });
    const paCorners: Array<{ x: number; z: number; rotY: number }> = [
      { x: -7.4, z: 7.4, rotY: -Math.PI * 0.25 },
      { x: 7.4, z: 7.4, rotY: Math.PI * 0.25 },
      { x: -7.4, z: -7.4, rotY: -Math.PI * 0.75 },
      { x: 7.4, z: -7.4, rotY: Math.PI * 0.75 },
    ];
    const speakerParts: THREE.BufferGeometry[] = [];
    const paParentMat = new THREE.Matrix4();
    const paBoxMat = new THREE.Matrix4();
    const rotY = new THREE.Matrix4();
    const rotX = new THREE.Matrix4();
    for (const pa of paCorners) {
      paParentMat.makeTranslation(pa.x, 12.0, pa.z).multiply(rotY.makeRotationY(pa.rotY));
      for (let u = 0; u < 9; u++) {
        const box = new THREE.BoxGeometry(1.25, 0.38, 0.75);
        paBoxMat.makeTranslation(0, -u * 0.44, u * 0.04).multiply(rotX.makeRotationX(u * 0.05));
        box.applyMatrix4(paBoxMat.premultiply(paParentMat));
        speakerParts.push(box);
      }
    }
    const mergedSpeakers = mergeGeometries(speakerParts, false);
    speakerParts.forEach((g) => g.dispose());
    if (mergedSpeakers) {
      this.group.add(new THREE.Mesh(mergedSpeakers, speakerMat));
    }

    // 6. Centro del escenario: Pedestal dorado y micrófono
    const centerGroup = new THREE.Group();
    centerGroup.position.set(0, stageHeight + 0.03, 0);

    this.micAuraMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const aura = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.78, 48), this.micAuraMat);
    aura.rotation.x = -Math.PI / 2;
    aura.position.y = 0.02;
    centerGroup.add(aura);

    const micPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 1.75, 12),
      new THREE.MeshStandardMaterial({ color: '#d4d8e2', roughness: 0.2, metalness: 0.92 })
    );
    micPole.position.set(0, 0.88, 1.4);
    centerGroup.add(micPole);

    const micHead = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.048, 0.1, 8, 12),
      new THREE.MeshStandardMaterial({ color: '#f4f4f5', roughness: 0.22, metalness: 0.95 })
    );
    micHead.position.set(0, 1.78, 1.44);
    centerGroup.add(micHead);

    const riser = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 3.1, 0.32, 32),
      new THREE.MeshStandardMaterial({ color: '#1b1d28', roughness: 0.4, metalness: 0.7 })
    );
    riser.position.set(0, 0.16, -1.4);
    centerGroup.add(riser);

    this.group.add(centerGroup);

    // 6b. ARTISTA LUIS VEGA EN EL CENTRO DEL ESCENARIO (aparece al pulsar "Simular Show")
    this.performerRoot.position.set(0, stageHeight + 0.04, 0.2);
    this.performerRoot.visible = false;

    this.performerSpriteMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      color: '#fff6e8',
      toneMapped: false,
    });

    // Micrófono de canto frente al artista dentro del billboard para acompañarlo al girar
    const singerMicGroup = new THREE.Group();
    singerMicGroup.position.set(0.08, 0, 0.52);
    const singerMicBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.04, 16),
      new THREE.MeshStandardMaterial({ color: '#181a22', roughness: 0.35, metalness: 0.85 })
    );
    singerMicBase.position.y = 0.02;
    const singerMicStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.025, 2.05, 12),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.2, metalness: 0.92 })
    );
    singerMicStand.position.y = 1.04;
    const singerMicBoom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.58, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.2, metalness: 0.92 })
    );
    singerMicBoom.position.set(-0.04, 2.12, -0.18);
    singerMicBoom.rotation.x = -1.15;
    const singerMicHead = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.05, 0.09, 8, 12),
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fbbf24',
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.95,
      })
    );
    singerMicHead.position.set(-0.05, 2.22, -0.44);
    singerMicGroup.add(singerMicBase, singerMicStand, singerMicBoom, singerMicHead);
    this.performerBillboard.add(singerMicGroup);

    // Haz de reflector dorado vertical exclusivo iluminando a Luis Vega desde la parrilla superior
    this.performerSpotMat = createBeamMaterial('#fde68a', !isMobile);
    this.performerSpotMat.uniforms['uOpacity'].value = 0;
    const performerSpotCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 2.35, 11.4, 24, 1, true),
      this.performerSpotMat
    );
    performerSpotCone.position.y = 5.7;
    this.performerRoot.add(performerSpotCone);

    this.performerRoot.add(this.performerBillboard);
    this.group.add(this.performerRoot);

    this.loadPerformerCutout('/luis-vega.webp');

    if (CONCERT_CONFIG.stageVideoUrl) {
      // Carga diferida: no descarga el video hasta que el usuario pulse "Simular Show"
      this.pendingVideoUrl = CONCERT_CONFIG.stageVideoUrl;
      this.pendingVideoIsObjectUrl = false;
    }

    // 7. Reflectores volumétricos 360° (4 en móvil, 8 en PC) + Sky-Trackers
    const beamConeGeo = new THREE.CylinderGeometry(0.2, 4.4, 21.0, isMobile ? 12 : 20, 1, true);
    for (const cfg of this.activeSpotConfigs) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, 13.0, cfg.z);

      const mat = createBeamMaterial(cfg.showColor, !isMobile);
      const beam = new THREE.Mesh(beamConeGeo, mat);
      beam.position.y = -10.5;
      pivot.add(beam);

      this.beamGroups.push(pivot);
      this.beamMaterials.push(mat);
      this.group.add(pivot);
    }

    const skyConeGeo = new THREE.CylinderGeometry(0.3, 5.2, 46, isMobile ? 12 : 18, 1, true);
    const skyList = isMobile ? SKY_TRACKER_CONFIGS.slice(0, 2) : SKY_TRACKER_CONFIGS;
    for (const cfg of skyList) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.x, 14.2, cfg.z);

      const mat = createBeamMaterial(cfg.color, !isMobile);
      const beam = new THREE.Mesh(skyConeGeo, mat);
      beam.position.y = 23;
      beam.rotation.x = Math.PI;
      pivot.add(beam);

      this.skyBeamGroups.push(pivot);
      this.skyBeamMaterials.push(mat);
      this.group.add(pivot);
    }

    // 8. Luz dinámica central del escenario en paleta Rojo Carmesí + Dorado Champán (1 solo PointLight de alto alcance)
    this.centerBounceLight = new THREE.PointLight('#f3cb78', 48, 96, 1.42);
    this.centerBounceLight.position.set(0, 8.6, 0);
    this.group.add(this.centerBounceLight);
  }

  /**
   * Carga la foto real de Luis Vega y remueve con flood-fill desde los bordes
   * el fondo blanco de estudio (preservando intactos los paneles blancos de su chaqueta).
   */
  private loadPerformerCutout(url: string): void {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxH = this.isMobile ? 512 : 1024;
      const scale = Math.min(1, maxH / img.naturalHeight);
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;

      const visited = new Uint8Array(w * h);
      const isBg = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const isNearWhite = (idx: number, minLum: number, maxDiff: number) => {
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        return r >= minLum && g >= minLum && b >= minLum && maxC - minC <= maxDiff;
      };

      const enqueue = (x: number, y: number) => {
        const idx = y * w + x;
        if (visited[idx]) return;
        if (!isNearWhite(idx, 232, 24)) return;
        visited[idx] = 1;
        isBg[idx] = 1;
        queue[tail++] = idx;
      };

      // Semillas desde los 4 bordes exteriores
      for (let x = 0; x < w; x++) {
        enqueue(x, 0);
        enqueue(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        enqueue(0, y);
        enqueue(w - 1, y);
      }

      // Semillas adicionales en los huecos blancos cerrados entre las tiras negras del brazo derecho y el torso
      const pocketStartX = Math.floor(w * 0.24);
      const pocketEndX = Math.floor(w * 0.37);
      const pocketStartY = Math.floor(h * 0.22);
      const pocketEndY = Math.floor(h * 0.44);
      for (let y = pocketStartY; y < pocketEndY; y += 2) {
        for (let x = pocketStartX; x < pocketEndX; x += 2) {
          const idx = y * w + x;
          if (!visited[idx] && isNearWhite(idx, 250, 8)) {
            visited[idx] = 1;
            isBg[idx] = 1;
            queue[tail++] = idx;
          }
        }
      }

      // Flood-fill BFS
      while (head < tail) {
        const idx = queue[head++];
        const x = idx % w;
        const y = (idx - x) / w;

        if (x > 0) {
          const n = idx - 1;
          if (!visited[n] && isNearWhite(n, 230, 26)) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
        if (x < w - 1) {
          const n = idx + 1;
          if (!visited[n] && isNearWhite(n, 230, 26)) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
        if (y > 0) {
          const n = idx - w;
          if (!visited[n] && isNearWhite(n, 230, 26)) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
        if (y < h - 1) {
          const n = idx + w;
          if (!visited[n] && isNearWhite(n, 230, 26)) {
            visited[n] = 1;
            isBg[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      // Aplicar transparencia y suavizar 1px de borde contra halo blanco
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          const p = idx * 4;
          if (isBg[idx]) {
            data[p + 3] = 0;
          } else {
            const touchesBg =
              (x > 0 && isBg[idx - 1]) ||
              (x < w - 1 && isBg[idx + 1]) ||
              (y > 0 && isBg[idx - w]) ||
              (y < h - 1 && isBg[idx + w]);
            if (touchesBg && isNearWhite(idx, 195, 36)) {
              data[p + 3] = Math.round(data[p + 3] * 0.35);
            }
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);

      // Recortar caja delimitadora ajustada para que las botas apoyen exactamente en y = 0
      let minX = w;
      let maxX = 0;
      let minY = h;
      let maxY = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (data[(y * w + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      const cropW = Math.max(1, maxX - minX + 1);
      const cropH = Math.max(1, maxY - minY + 1);
      const trimmed = document.createElement('canvas');
      trimmed.width = cropW;
      trimmed.height = cropH;
      const tCtx = trimmed.getContext('2d');
      if (!tCtx) return;
      tCtx.drawImage(off, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

      const tex = new THREE.CanvasTexture(trimmed);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.performerTexture = tex;
      this.performerSpriteMat.map = tex;
      this.performerSpriteMat.needsUpdate = true;

      // Escala escénica heroica (~3.2m de alto para verse nítido desde mesas VIP y 28 filas)
      const worldHeight = 3.25;
      const worldWidth = worldHeight * (cropW / cropH);
      const planeGeo = new THREE.PlaneGeometry(worldWidth, worldHeight);
      planeGeo.translate(0, worldHeight / 2, 0);

      this.performerSpriteMesh = new THREE.Mesh(planeGeo, this.performerSpriteMat);
      this.performerBillboard.add(this.performerSpriteMesh);
    };
    img.src = url;
  }

  /**
   * Carga un archivo de video local (desde public/show-video.mp4 o subido desde el navegador)
   * como textura WebGL nativa sincronizada en las 4 pantallas del escenario 360°.
   */
  setLocalVideoSource(url: string, isObjectUrl: boolean): void {
    this.cleanupVideo();
    this.pendingVideoUrl = url;
    this.pendingVideoIsObjectUrl = isObjectUrl;
    if (isObjectUrl) {
      this.activeObjectUrl = url;
    }

    const video = document.createElement('video');
    // crossOrigin debe definirse ANTES de src para que CORS funcione en WebGL (Chrome/Safari/iOS)
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    video.muted = this.isVideoMuted;
    video.src = url;

    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      toneMapped: false,
    });

    this.videoElement = video;
    this.videoTexture = tex;
    this.videoScreenMat = mat;
    this.videoReady = false;

    const handleVideoReady = () => {
      this.videoReady = true;
      if (this.isShowEnabled) {
        this.applyActiveScreenMaterial(true);
        if (video.paused) {
          this.tryPlayVideo(video);
        }
      }
    };

    video.addEventListener('loadeddata', handleVideoReady);
    video.addEventListener('canplay', handleVideoReady);
    video.addEventListener('playing', handleVideoReady);

    video.addEventListener('error', () => {
      this.videoReady = false;
      this.applyActiveScreenMaterial(this.isShowEnabled);
    });

    video.load();
  }

  private tryPlayVideo(video: HTMLVideoElement): void {
    video.muted = this.isVideoMuted;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Si el navegador exige inicio silenciado, reproducir en silencio como respaldo
        video.muted = true;
        video.play().catch(() => {});
      });
    }
  }

  private cleanupVideo(): void {
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.removeAttribute('src');
      this.videoElement.load();
      this.videoElement = null;
    }
    if (this.videoTexture) {
      this.videoTexture.dispose();
      this.videoTexture = null;
    }
    if (this.videoScreenMat) {
      this.videoScreenMat.dispose();
      this.videoScreenMat = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
    this.videoReady = false;
  }

  private applyActiveScreenMaterial(showEnabled: boolean): void {
    let nextMat: THREE.Material = this.canvasScreenMat;
    if (showEnabled) {
      const isPlayable = this.videoReady || (this.videoElement !== null && this.videoElement.readyState >= 2);
      if (isPlayable && this.videoScreenMat) {
        nextMat = this.videoScreenMat;
      } else if (CONCERT_CONFIG.stageYoutubeId) {
        nextMat = this.youtubeCutoutMat;
      }
    }
    for (const plane of this.allScreenPlanes) {
      plane.material = nextMat;
    }
  }

  setMuted(muted: boolean): void {
    this.isVideoMuted = muted;
    if (this.videoElement) {
      this.videoElement.muted = muted;
    }
  }

  setShowMode(enabled: boolean): void {
    this.isShowEnabled = enabled;

    if (enabled && !this.videoElement && this.pendingVideoUrl) {
      // Inicializar y comenzar streaming solo cuando el usuario activa "Simular Show"
      this.setLocalVideoSource(this.pendingVideoUrl, this.pendingVideoIsObjectUrl);
    }

    this.applyActiveScreenMaterial(enabled);

    if (this.videoElement) {
      if (enabled) {
        // Llamar play() de inmediato dentro del clic del usuario para desbloquear audio y streaming instantáneo
        this.tryPlayVideo(this.videoElement);
      } else {
        this.videoElement.pause();
      }
    }

    gsap.to(this.showIntensity, {
      value: enabled ? 1 : 0,
      duration: 1.45,
      ease: 'power2.inOut',
    });

    gsap.killTweensOf(this.performerAnim);
    if (enabled) {
      this.performerRoot.visible = true;
      gsap.to(this.performerAnim, {
        opacity: 1,
        scale: 1,
        liftY: 0,
        duration: 1.05,
        ease: 'back.out(1.25)',
      });
    } else {
      gsap.to(this.performerAnim, {
        opacity: 0,
        scale: 0.01,
        liftY: -0.9,
        duration: 0.65,
        ease: 'power2.in',
        onComplete: () => {
          if (this.performerAnim.opacity < 0.02) {
            this.performerRoot.visible = false;
          }
        },
      });
    }
  }

  update(elapsedTime: number, camera?: THREE.Camera): void {
    const t = elapsedTime;
    const intensity = this.showIntensity.value;

    // Animar presencia y canto de Luis Vega en el centro del escenario durante "Simular Show"
    if (this.performerRoot.visible) {
      const pOpacity = this.performerAnim.opacity;
      const pScale = this.performerAnim.scale;
      const singingSway = Math.sin(t * 2.5) * 0.045 * pOpacity;
      const beatBounce = Math.abs(Math.sin(t * 4.2)) * 0.055 * pOpacity;

      this.performerSpriteMat.opacity = pOpacity;
      this.performerBillboard.scale.set(pScale, pScale, pScale);
      this.performerBillboard.position.y = this.performerAnim.liftY + beatBounce;
      if (this.performerSpriteMesh) {
        this.performerSpriteMesh.rotation.z = singingSway;
      }

      this.performerSpotMat.uniforms['uOpacity'].value = 0.24 * pOpacity;

      // Orientar suavemente hacia la cámara en el eje Y para que siempre cante de frente en el estadio 360°
      if (camera) {
        this.performerRoot.getWorldPosition(this.stageWorldPos);
        const angleToCam = Math.atan2(
          camera.position.x - this.stageWorldPos.x,
          camera.position.z - this.stageWorldPos.z
        );
        this.performerBillboard.rotation.y = angleToCam;
      }
    }

    for (let i = 0; i < this.activeSpotConfigs.length; i++) {
      const cfg = this.activeSpotConfigs[i];
      const pivot = this.beamGroups[i];
      const mat = this.beamMaterials[i];
      pivot.rotation.x = cfg.dirZ + Math.sin(t * (0.65 + i * 0.06) + cfg.phase) * (0.08 + intensity * 0.34);
      pivot.rotation.z = -cfg.dirX + Math.cos(t * (0.52 + i * 0.05) + cfg.phase) * (0.08 + intensity * 0.34);
      const pulse = 0.85 + 0.15 * Math.sin(t * 3.2 + cfg.phase);
      mat.uniforms['uOpacity'].value = 0.035 + intensity * 0.27 * pulse;
    }

    for (let i = 0; i < this.skyBeamGroups.length; i++) {
      const cfg = SKY_TRACKER_CONFIGS[i];
      const pivot = this.skyBeamGroups[i];
      const mat = this.skyBeamMaterials[i];
      pivot.rotation.z = cfg.tiltZ + Math.sin(t * 0.52 + cfg.phase) * 0.24;
      pivot.rotation.x = cfg.tiltX + Math.cos(t * 0.38 + cfg.phase) * 0.16;
      mat.uniforms['uOpacity'].value = 0.03 + intensity * 0.22;
    }

    const beat = 0.5 + 0.5 * Math.sin(t * 4.2);
    const hueShift = (t * 0.06) % 1;
    // Paleta roja carmesí terciopelo + dorado champán cálido
    this.colorA.set('#dc1c26').offsetHSL(Math.sin(t * 0.4) * 0.015, 0, Math.sin(t * 1.8) * 0.05);
    this.colorB.set('#f3cb78').offsetHSL(Math.cos(t * 0.35) * 0.012, 0, Math.cos(t * 1.5) * 0.04);
    this.colorBlend.copy(this.colorA).lerp(this.colorB, 0.42 + 0.38 * Math.sin(t * 0.75));

    this.centerBounceLight.intensity = 48 + intensity * (135 + beat * 42);
    this.centerBounceLight.color.copy(intensity > 0.05 ? this.colorBlend : this.idleWarm);

    this.ledStripMat.emissiveIntensity = 1.75 + intensity * (2.4 + beat * 0.85);
    if (intensity > 0.2) {
      this.ledStripMat.emissive
        .copy(this.baseGold)
        .lerp(this.colorA, 0.35 + 0.3 * Math.sin(t * 1.6));
    } else {
      this.ledStripMat.emissive.copy(this.baseGold);
    }

    this.micAuraMat.opacity = 0.26 + intensity * (0.45 + beat * 0.16);

    // Asegurar que las 4 pantallas cambien al material de video en cuanto llegue el primer frame decodificado
    const hasVideoFrame =
      this.isShowEnabled &&
      this.videoElement !== null &&
      this.videoScreenMat !== null &&
      (this.videoReady || this.videoElement.readyState >= 2);
    if (hasVideoFrame && this.allScreenPlanes[0]?.material !== this.videoScreenMat) {
      this.applyActiveScreenMaterial(true);
    }

    // No redibujar ni subir CanvasTexture a la GPU cuando YouTube o un video local ya cubren las 4 pantallas
    const videoCoveringScreens =
      this.isShowEnabled && (Boolean(CONCERT_CONFIG.stageYoutubeId) || hasVideoFrame);

    if (!videoCoveringScreens) {
      const redrawInterval = this.isMobile ? 0.16 : 0.055;
      if (t - this.lastDrawTime > redrawInterval) {
        this.lastDrawTime = t;
        this.drawVisualizer(t, intensity, hueShift);
        this.canvasTexture.needsUpdate = true;
      }
    }
  }

  private drawVisualizer(t: number, intensity: number, hueShift: number): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const beat = 0.5 + 0.5 * Math.sin(t * 4.2);

    const bgGrad = ctx.createRadialGradient(cx, cy, 30, cx, cy, w * 0.68);
    if (intensity > 0.05) {
      bgGrad.addColorStop(0, `rgba(176, 16, 26, ${0.95})`);
      bgGrad.addColorStop(0.5, `rgba(98, 6, 14, 1)`);
      bgGrad.addColorStop(1, '#260205');
    } else {
      bgGrad.addColorStop(0, '#7d0811');
      bgGrad.addColorStop(0.55, '#460309');
      bgGrad.addColorStop(1, '#1a0104');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    if (intensity > 0.03) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.14);
      const rayCount = 16;
      for (let i = 0; i < rayCount; i++) {
        ctx.rotate((Math.PI * 2) / rayCount);
        const rayGrad = ctx.createLinearGradient(0, 0, w * 0.52, 0);
        const alpha = (0.05 + 0.1 * Math.sin(t * 2.5 + i)) * intensity;
        rayGrad.addColorStop(0, `rgba(243, 203, 120, ${alpha * 1.6})`);
        rayGrad.addColorStop(0.5, `rgba(220, 28, 38, ${alpha})`);
        rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w * 0.52, -16);
        ctx.lineTo(w * 0.52, 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const baseRadius = 112 + Math.sin(t * 1.1) * 4 + intensity * (14 * beat);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius + 18, 0, Math.PI * 2);
    const haloGrad = ctx.createRadialGradient(cx, cy, baseRadius * 0.72, cx, cy, baseRadius + 58);
    haloGrad.addColorStop(0, 'rgba(0,0,0,0)');
    haloGrad.addColorStop(0.45, `rgba(243, 203, 120, ${0.38 + intensity * 0.5})`);
    haloGrad.addColorStop(0.75, `rgba(200, 20, 31, ${0.22 + intensity * 0.34})`);
    haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = haloGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = '#2d0206';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(243, 203, 120, ${0.65 + intensity * 0.35})`;
    ctx.lineWidth = 2.2 + intensity * 2.2;
    ctx.stroke();
    ctx.restore();

    const barCount = 44;
    const totalBarWidth = w * 0.78;
    const startX = (w - totalBarWidth) / 2;
    const barStep = totalBarWidth / barCount;
    const barW = barStep * 0.56;

    for (let i = 0; i < barCount; i++) {
      const distFromCenter = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2);
      const wave =
        Math.abs(Math.sin(t * 4.5 + i * 0.42)) * 0.55 +
        Math.abs(Math.cos(t * 2.8 - i * 0.28)) * 0.45;
      const idleH = 4 + (1 - distFromCenter) * 12 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 0.3));
      const showH = 14 + (1 - distFromCenter * 0.72) * 118 * wave * (0.65 + 0.35 * beat);
      const barH = idleH + (showH - idleH) * intensity;

      const x = startX + i * barStep;
      const y = h - 26 - barH;
      const goldMix = 0.5 + 0.5 * Math.sin(hueShift * Math.PI * 2 + distFromCenter * 3);
      ctx.fillStyle =
        intensity > 0.1
          ? goldMix > 0.45
            ? `rgba(243, 203, 120, ${0.42 + intensity * 0.5})`
            : `rgba(220, 28, 38, ${0.42 + intensity * 0.5})`
          : 'rgba(243, 203, 120, 0.3)';
      ctx.fillRect(x, y, barW, barH);
    }

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const ang = p.angle + t * p.speed * (0.35 + intensity * 1.65);
      const radX = p.radius * w * (0.44 + intensity * 0.08 * Math.sin(t * 2 + i));
      const radY = p.radius * h * 0.44;
      const px = cx + Math.cos(ang) * radX;
      const py = cy + Math.sin(ang) * radY;
      const alpha = (0.28 + 0.45 * Math.sin(t * 3 + i)) * (0.45 + intensity * 0.55);
      ctx.fillStyle = `hsla(${38 + p.hueOffset * intensity}, 95%, 72%, ${Math.max(0.05, alpha)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.size * (0.8 + intensity * 0.65), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = intensity > 0.2 ? 'rgba(245, 158, 11, 0.85)' : 'rgba(245, 176, 65, 0.4)';
    ctx.shadowBlur = 18 + intensity * 22;
    ctx.fillStyle = '#fff9ed';
    const fontScale = w / 1024;
    ctx.font = `600 ${Math.round(64 * fontScale)}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillText(CONCERT_CONFIG.artist, cx, cy - 12 * fontScale);

    ctx.shadowBlur = 8;
    ctx.fillStyle = intensity > 0.2 ? '#fde68a' : 'rgba(245, 176, 65, 0.82)';
    ctx.font = `500 ${Math.round(18 * fontScale)}px "Inter", sans-serif`;
    ctx.fillText(CONCERT_CONFIG.tour.split('').join(' '), cx, cy + 34 * fontScale);

    ctx.fillStyle = 'rgba(255,255,255,0.44)';
    ctx.font = `400 ${Math.round(13 * fontScale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      intensity > 0.5
        ? '● 360° GALA LIVE SIMULATION'
        : `${CONCERT_CONFIG.venue.toUpperCase()} · ${CONCERT_CONFIG.city.toUpperCase()}`,
      cx,
      44 * fontScale
    );
    ctx.restore();
  }

  dispose(): void {
    gsap.killTweensOf(this.showIntensity);
    gsap.killTweensOf(this.performerAnim);
    this.cleanupVideo();
    this.canvasTexture.dispose();
    if (this.performerTexture) this.performerTexture.dispose();
    this.performerSpriteMat.dispose();
    this.performerSpotMat.dispose();
    this.beamMaterials.forEach((m) => m.dispose());
    this.skyBeamMaterials.forEach((m) => m.dispose());
    this.youtubeCutoutMat.dispose();
    this.canvasScreenMat.dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
