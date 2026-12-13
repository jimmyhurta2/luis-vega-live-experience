import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import gsap from 'gsap';
import { GRANDSTAND_ROW_COUNT, VENUE_DIMENSIONS } from '../data/seating.data';

function createOvalRingGeometry(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  segments = 84
): THREE.ShapeGeometry {
  const outer = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const x = Math.cos(a) * outerRx;
    const y = Math.sin(a) * outerRz;
    if (i === 0) outer.moveTo(x, y);
    else outer.lineTo(x, y);
  }

  if (innerRx > 0 && innerRz > 0) {
    const hole = new THREE.Path();
    for (let i = segments; i >= 0; i--) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a) * innerRx;
      const y = Math.sin(a) * innerRz;
      if (i === segments) hole.moveTo(x, y);
      else hole.lineTo(x, y);
    }
    outer.holes.push(hole);
  }

  const geo = new THREE.ShapeGeometry(outer, 1);
  // Normalizar UVs a [0..1] para que las franjas de césped de estadio se vean nítidas y proporcionales
  const posAttr = geo.attributes['position'];
  const uvAttr = geo.attributes['uv'];
  if (posAttr && uvAttr) {
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i);
      const py = posAttr.getY(i);
      uvAttr.setXY(i, (px + outerRx) / (outerRx * 2), (py + outerRz) / (outerRz * 2));
    }
    uvAttr.needsUpdate = true;
  }
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Construye en 1 solo draw call las líneas blancas reglamentarias de la cancha rectangular de fútbol (48m × 66m).
 */
function createFootballPitchLinesGeometry(): THREE.BufferGeometry | null {
  const halfW = 24.0;
  const halfL = 33.0;
  const lw = 0.28;
  const parts: THREE.BufferGeometry[] = [];

  const addLine = (x: number, z: number, w: number, l: number) => {
    const g = new THREE.PlaneGeometry(w, l);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0, z);
    parts.push(g);
  };

  // Perímetro rectangular de la cancha de fútbol dentro del óvalo verde
  addLine(0, -halfL, halfW * 2 + lw, lw);
  addLine(0, halfL, halfW * 2 + lw, lw);
  addLine(-halfW, 0, lw, halfL * 2);
  addLine(halfW, 0, lw, halfL * 2);

  // Línea de medio campo
  addLine(0, 0, halfW * 2, lw);

  // Círculo central
  const centerCircle = new THREE.RingGeometry(6.1, 6.1 + lw, 48);
  centerCircle.rotateX(-Math.PI / 2);
  parts.push(centerCircle);

  // Áreas grandes, áreas chicas y puntos de penal (Norte y Sur)
  for (const dir of [-1, 1]) {
    const goalZ = dir * halfL;
    const penBoxZ = goalZ - dir * 9.5;
    const goalBoxZ = goalZ - dir * 3.8;

    // Área grande (24m × 9.5m)
    addLine(0, penBoxZ, 24.0 + lw, lw);
    addLine(-12.0, (goalZ + penBoxZ) / 2, lw, 9.5);
    addLine(12.0, (goalZ + penBoxZ) / 2, lw, 9.5);

    // Área chica (11m × 3.8m)
    addLine(0, goalBoxZ, 11.0 + lw, lw);
    addLine(-5.5, (goalZ + goalBoxZ) / 2, lw, 3.8);
    addLine(5.5, (goalZ + goalBoxZ) / 2, lw, 3.8);

    // Semicírculo (media luna) del área penal
    const arc = new THREE.RingGeometry(
      4.5,
      4.5 + lw,
      24,
      1,
      dir === 1 ? Math.PI * 0.16 : Math.PI * 1.16,
      Math.PI * 0.68
    );
    arc.rotateX(-Math.PI / 2);
    arc.translate(0, 0, goalZ - dir * 7.2);
    parts.push(arc);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function createSlopedOvalEmbankment(
  innerRx: number,
  innerRz: number,
  outerRx: number,
  outerRz: number,
  innerY: number,
  outerY: number,
  segments = 84
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * Math.PI * 2;
    const cosA = Math.cos(a);
    const sinA = Math.sin(a);
    positions.push(cosA * innerRx, innerY, sinA * innerRz);
    uvs.push(t * 12, 0);
    positions.push(cosA * outerRx, outerY, sinA * outerRz);
    uvs.push(t * 12, 1);
  }

  for (let i = 0; i < segments; i++) {
    const base = i * 2;
    indices.push(base, base + 2, base + 1);
    indices.push(base + 1, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createArcTierGeometry(
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
  depth: number,
  segments = 32
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;

  for (let i = 0; i <= segments; i++) {
    const a = startRad + ((endRad - startRad) * i) / segments;
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  for (let i = segments; i >= 0; i--) {
    const a = startRad + ((endRad - startRad) * i) / segments;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createOvalWallArc(
  rx: number,
  rz: number,
  thickness: number,
  height: number,
  startAngle: number,
  endAngle: number,
  segments = 40
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i++) {
    const a = startAngle + ((endAngle - startAngle) * i) / segments;
    const x = Math.cos(a) * (rx + thickness);
    const y = Math.sin(a) * (rz + thickness);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segments; i >= 0; i--) {
    const a = startAngle + ((endAngle - startAngle) * i) / segments;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * rz;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createLuxuryTurfTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Color original de césped nocturno de gala con franjas de corte clásicas de estadio de fútbol
  ctx.fillStyle = '#0f2b1b';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(26, 68, 42, 0.5)' : 'rgba(10, 28, 17, 0.44)';
    ctx.fillRect(0, i * 32, 512, 32);
  }

  for (let i = 0; i < 3600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(46, 102, 62, 0.14)' : 'rgba(5, 14, 9, 0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function createStarfield(isMobile: boolean): THREE.Points {
  const count = isMobile ? 950 : 3200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.06 + rand() * 0.94);
    const radius = 265 + rand() * 85;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const tint = rand();
    if (tint < 0.22) c.set('#fde68a');
    else if (tint < 0.48) c.set('#bfdbfe');
    else c.set('#ffffff');

    const brightness = 0.55 + rand() * 0.45;
    colors[i * 3] = c.r * brightness;
    colors[i * 3 + 1] = c.g * brightness;
    colors[i * 3 + 2] = c.b * brightness;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.85,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    sizeAttenuation: true,
    depthWrite: false,
  });

  return new THREE.Points(geo, mat);
}

const FLOODLIGHT_TOWERS = [
  { x: -58.0, z: -36.0, rotY: 0.95 },
  { x: -58.0, z: 36.0, rotY: 2.18 },
  { x: 58.0, z: -36.0, rotY: -0.95 },
  { x: 58.0, z: 36.0, rotY: -2.18 },
] as const;

/**
 * Estadio Ovalado 360° de estética oscura/premium (como el primer render de lujo):
 * - 28 filas curvas en la Tribuna Azul (Oeste) con escaleras LED doradas y techo blanco con 5 aletas triangulares
 * - 28 filas curvas en la Gradería de Hormigón Oscuro (Este) con cabina de prensa iluminada
 * - Pista atlética obsidiana-terracota con filetes LED dorados, cancha nocturna y cielo estrellado
 */
export class OpenAirVenueBuilder {
  readonly group = new THREE.Group();

  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly moonDirLight: THREE.DirectionalLight;
  private readonly fillDirLight: THREE.DirectionalLight;
  private readonly towerPanelMats: THREE.MeshStandardMaterial[] = [];
  private readonly goldTrimMats: THREE.MeshStandardMaterial[] = [];
  private readonly starfield: THREE.Points;
  private readonly grassTexture: THREE.CanvasTexture;

  private readonly isMobile: boolean;

  constructor(isMobile = false) {
    this.isMobile = isMobile;
    // 1. Cielo nocturno astronómico de lujo + estrellas + luna cálida
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#060205') },
        uMidColor: { value: new THREE.Color('#190509') },
        uHorizonColor: { value: new THREE.Color('#47080f') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.22, 0.82, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(390, isMobile ? 20 : 36, isMobile ? 14 : 24),
        skyMat
      )
    );

    this.starfield = createStarfield(isMobile);
    this.group.add(this.starfield);

    const moonGroup = new THREE.Group();
    moonGroup.position.set(55, 72, -135);
    moonGroup.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(3.8, 24, 24),
        new THREE.MeshBasicMaterial({ color: '#fff4d6', toneMapped: false })
      )
    );
    moonGroup.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(7.2, 24, 24),
        new THREE.MeshBasicMaterial({
          color: '#f5b041',
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    this.group.add(moonGroup);

    // 2. Iluminación ambiental cálida en paleta Carmesí Terciopelo + Dorado Champán + Marfil
    // Dos DirectionalLight (oro + relleno carmesí suave) reemplazan 5 PointLights pesados con ~3x menos costo GPU
    this.ambientLight = new THREE.AmbientLight('#f2d7c2', isMobile ? 0.65 : 0.48);
    this.hemiLight = new THREE.HemisphereLight('#f0c888', '#3d070c', isMobile ? 0.88 : 0.72);
    this.moonDirLight = new THREE.DirectionalLight('#fff0d6', isMobile ? 1.15 : 1.05);
    this.moonDirLight.position.set(-36, 54, 42);
    if (!isMobile) {
      this.moonDirLight.castShadow = true;
      this.moonDirLight.shadow.mapSize.set(2048, 2048);
      this.moonDirLight.shadow.camera.left = -75;
      this.moonDirLight.shadow.camera.right = 75;
      this.moonDirLight.shadow.camera.top = 75;
      this.moonDirLight.shadow.camera.bottom = -75;
      this.moonDirLight.shadow.camera.near = 10;
      this.moonDirLight.shadow.camera.far = 210;
      this.moonDirLight.shadow.bias = -0.0004;
    }
    this.fillDirLight = new THREE.DirectionalLight('#ff9a8b', isMobile ? 0.42 : 0.48);
    this.fillDirLight.position.set(48, 34, -44);
    this.group.add(this.ambientLight, this.hemiLight, this.moonDirLight, this.fillDirLight);

    // Material LED champán-dorado oficial de la gira
    const goldLedMat = new THREE.MeshStandardMaterial({
      color: '#fdf2d6',
      emissive: '#e5b454',
      emissiveIntensity: 1.5,
      toneMapped: false,
    });
    this.goldTrimMats.push(goldLedMat);

    // 3. Suelo exterior gris grafito oscuro + camino perimetral y talud en tonos grises oscuros
    this.grassTexture = createLuxuryTurfTexture();
    const outerTerrain = new THREE.Mesh(
      new THREE.CircleGeometry(310, 72),
      new THREE.MeshStandardMaterial({ color: '#232730', roughness: 0.84, metalness: 0.1 })
    );
    outerTerrain.rotation.x = -Math.PI / 2;
    outerTerrain.position.y = -0.1;
    outerTerrain.receiveShadow = true;
    this.group.add(outerTerrain);

    const perimeterRoad = new THREE.Mesh(
      createOvalRingGeometry(56.0, 66.0, 61.5, 71.5, 84),
      new THREE.MeshStandardMaterial({ color: '#1b1e26', roughness: 0.65, metalness: 0.16 })
    );
    perimeterRoad.position.set(0, -0.04, 0);
    perimeterRoad.receiveShadow = true;
    this.group.add(perimeterRoad);

    // Talud inclinado en gris pizarra oscuro rodeando la pista
    const embankment = new THREE.Mesh(
      createSlopedOvalEmbankment(39.0, 51.0, 51.5, 62.5, -0.02, 2.8, 84),
      new THREE.MeshStandardMaterial({ color: '#2c303a', roughness: 0.84, metalness: 0.1 })
    );
    embankment.receiveShadow = true;
    this.group.add(embankment);

    // 4. Pista Atlética Ovalada y medias lunas interiores rodeando la cancha rectangular
    const trackMesh = new THREE.Mesh(
      createOvalRingGeometry(34.5, 46.5, 39.2, 51.2, 84),
      new THREE.MeshStandardMaterial({ color: '#4a2c24', roughness: 0.55, metalness: 0.18 })
    );
    trackMesh.position.y = -0.005;
    trackMesh.receiveShadow = true;
    this.group.add(trackMesh);

    // Base interior gris grafito oscuro en las cabeceras curvas (medias lunas)
    const innerApron = new THREE.Mesh(
      createOvalRingGeometry(0, 0, 34.5, 46.5, 84),
      new THREE.MeshStandardMaterial({ color: '#242832', roughness: 0.72, metalness: 0.14 })
    );
    innerApron.position.y = 0.0;
    innerApron.receiveShadow = true;
    this.group.add(innerApron);

    // 5. Cancha RECTANGULAR de fútbol (48m × 66m) con césped nocturno + líneas blancas reglamentarias
    const pitchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(48.0, 66.0),
      new THREE.MeshStandardMaterial({
        map: this.grassTexture,
        roughness: 0.65,
        metalness: 0.1,
      })
    );
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.position.y = 0.004;
    pitchMesh.receiveShadow = true;
    this.group.add(pitchMesh);

    const pitchLinesGeo = createFootballPitchLinesGeometry();
    if (pitchLinesGeo) {
      const pitchLines = new THREE.Mesh(
        pitchLinesGeo,
        new THREE.MeshBasicMaterial({
          color: '#e5efe7',
          transparent: true,
          opacity: 0.72,
        })
      );
      pitchLines.position.y = 0.009;
      this.group.add(pitchLines);
    }

    const [, , scz] = VENUE_DIMENSIONS.stageCenter;
    const carpetMat = new THREE.MeshStandardMaterial({
      color: '#222630',
      roughness: 0.48,
      metalness: 0.22,
    });
    const walkways: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
      // Pasillo central Sur-Norte dentro de la cancha rectangular
      { pos: [0, 0.014, 0], size: [2.2, 0.02, 66.0] },
      // Pasillo transversal Este-Oeste dentro de la cancha rectangular
      { pos: [0, 0.014, scz], size: [48.0, 0.02, 2.2] },
      // Alfombra perimetral elegante rodeando el escenario 360°
      { pos: [0, 0.013, scz], size: [16.8, 0.02, 16.8] },
    ];
    for (const w of walkways) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...w.size), carpetMat);
      m.position.set(...w.pos);
      m.receiveShadow = true;
      this.group.add(m);
    }

    // Tiras LED doradas finas flanqueando el pasillo central de honor
    for (const side of [-1.12, 1.12]) {
      const stripS = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 26.5), goldLedMat);
      stripS.position.set(side, 0.02, scz + 21.8);
      const stripN = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 21.0), goldLedMat);
      stripN.position.set(side, 0.02, scz - 19.2);
      this.group.add(stripS, stripN);
    }

    // 6. Muros perimetrales curvos (Blanco satinado al Norte, Bronce-Ladrillo oscuro con Portal Sur iluminado)
    const northWhiteWall = new THREE.Mesh(
      createOvalWallArc(51.5, 62.5, 0.65, 4.8, Math.PI * 1.14, Math.PI * 1.86, 40),
      new THREE.MeshStandardMaterial({ color: '#b8c4d4', roughness: 0.48, metalness: 0.22 })
    );
    northWhiteWall.position.y = 4.8;
    this.group.add(northWhiteWall);

    const southWallMat = new THREE.MeshStandardMaterial({
      color: '#4a261e',
      roughness: 0.72,
      metalness: 0.16,
    });
    const southLeftWall = new THREE.Mesh(
      createOvalWallArc(51.5, 62.5, 0.65, 4.2, Math.PI * 0.14, Math.PI * 0.48, 22),
      southWallMat
    );
    southLeftWall.position.y = 4.2;
    const southRightWall = new THREE.Mesh(
      createOvalWallArc(51.5, 62.5, 0.65, 4.2, Math.PI * 0.52, Math.PI * 0.86, 22),
      southWallMat
    );
    southRightWall.position.y = 4.2;

    // Portal Sur iluminado con dintel dorado
    const gateMat = new THREE.MeshStandardMaterial({ color: '#1b1d28', roughness: 0.4, metalness: 0.6 });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.1), gateMat);
    leftPillar.position.set(-3.0, 2.6, 62.7);
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.1), gateMat);
    rightPillar.position.set(3.0, 2.6, 62.7);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 1.2), gateMat);
    lintel.position.set(0, 5.2, 62.7);
    const lintelLed = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.12, 0.14), goldLedMat);
    lintelLed.position.set(0, 4.92, 62.08);
    this.group.add(southLeftWall, southRightWall, leftPillar, rightPillar, lintel, lintelLed);

    // 7. TRIBUNA AZUL CURVA — 28 FILAS (Oeste) con techo blanco de 5 aletas y escaleras LED doradas
    this.build28RowBlueWestGrandstand(goldLedMat, isMobile);

    // 8. GRADERÍA CURVA DE HORMIGÓN OSCURO — 28 FILAS (Este) con cabina central de prensa iluminada
    this.build28RowEastGrandstand(goldLedMat);

    // 9. 4 Torres de iluminación de celosía metálica (fusionadas en pocos draw calls)
    this.buildFloodlightTowers();

    // Congelar matrices estáticas del recinto (excepto starfield que rota) para ahorrar CPU cada frame
    this.group.updateMatrixWorld(true);
    this.group.traverse((obj) => {
      if (obj !== this.group && obj !== this.starfield) {
        obj.matrixAutoUpdate = false;
      }
    });
  }

  private build28RowBlueWestGrandstand(
    goldLedMat: THREE.MeshStandardMaterial,
    isMobile: boolean
  ): void {
    const {
      westArcCenterX,
      arcCenterZ,
      firstRowRadius,
      rowRadialStep,
      firstRowElevation,
      rowVerticalStep,
    } = VENUE_DIMENSIONS;

    const westGroup = new THREE.Group();
    westGroup.position.set(westArcCenterX, 0, arcCenterZ);

    const blueEvenMat = new THREE.MeshStandardMaterial({
      color: '#13274a',
      roughness: 0.62,
      metalness: 0.22,
    });
    const blueOddMat = new THREE.MeshStandardMaterial({
      color: '#193566',
      roughness: 0.58,
      metalness: 0.24,
    });
    const darkStructureMat = new THREE.MeshStandardMaterial({
      color: '#111521',
      roughness: 0.55,
      metalness: 0.45,
    });

    // 28 filas curvas exactas fusionadas en 2 draw calls (pares e impares) para 60 FPS fluidos
    const evenGeos: THREE.BufferGeometry[] = [];
    const oddGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < GRANDSTAND_ROW_COUNT; i++) {
      const innerR = firstRowRadius - 0.36 + i * rowRadialStep;
      const outerR = innerR + rowRadialStep + 0.04;
      const elev = firstRowElevation + i * rowVerticalStep;
      const geo = createArcTierGeometry(innerR, outerR, 154, 206, elev, 28);
      geo.translate(0, elev, 0);
      if (i % 2 === 0) evenGeos.push(geo);
      else oddGeos.push(geo);
    }
    const mergedBlueEven = mergeGeometries(evenGeos, false);
    const mergedBlueOdd = mergeGeometries(oddGeos, false);
    evenGeos.forEach((g) => g.dispose());
    oddGeos.forEach((g) => g.dispose());
    if (mergedBlueEven) westGroup.add(new THREE.Mesh(mergedBlueEven, blueEvenMat));
    if (mergedBlueOdd) westGroup.add(new THREE.Mesh(mergedBlueOdd, blueOddMat));

    const outerRadius = firstRowRadius + GRANDSTAND_ROW_COUNT * rowRadialStep;
    const topHeight = firstRowElevation + GRANDSTAND_ROW_COUNT * rowVerticalStep + 1.2;

    // Muro trasero curvo elegante
    const backWall = new THREE.Mesh(
      createArcTierGeometry(outerRadius - 0.1, outerRadius + 0.8, 154, 206, topHeight, 32),
      darkStructureMat
    );
    backWall.position.y = topHeight;
    westGroup.add(backWall);

    // Barandal delantero de vidrio templado + filete LED dorado perimetral
    const frontGlass = new THREE.Mesh(
      createArcTierGeometry(firstRowRadius - 0.62, firstRowRadius - 0.44, 154, 206, 1.1, 32),
      new THREE.MeshStandardMaterial({
        color: '#2563eb',
        roughness: 0.15,
        metalness: 0.7,
        transparent: true,
        opacity: 0.36,
      })
    );
    frontGlass.position.y = firstRowElevation + 1.1;
    westGroup.add(frontGlass);

    const frontLed = new THREE.Mesh(
      createArcTierGeometry(firstRowRadius - 0.64, firstRowRadius - 0.42, 154, 206, 0.09, 32),
      goldLedMat
    );
    frontLed.position.y = firstRowElevation + 0.08;
    westGroup.add(frontLed);

    // 2 Escaleras radiales iluminadas con LED dorado en cada una de las 28 filas (InstancedMesh)
    const stairStepGeo = new THREE.BoxGeometry(0.76, 0.06, 1.85);
    const stairLedGeo = new THREE.BoxGeometry(0.08, 0.05, 1.65);
    const stairDegs = [169.8, 190.2];
    const totalSteps = stairDegs.length * GRANDSTAND_ROW_COUNT;

    const stairStepInst = new THREE.InstancedMesh(
      stairStepGeo,
      new THREE.MeshStandardMaterial({ color: '#1b2234', roughness: 0.7 }),
      totalSteps
    );
    const stairLedInst = new THREE.InstancedMesh(stairLedGeo, goldLedMat, totalSteps);
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (const deg of stairDegs) {
      const rad = (deg * Math.PI) / 180;
      for (let i = 0; i < GRANDSTAND_ROW_COUNT; i++) {
        const r = firstRowRadius + i * rowRadialStep;
        const elev = firstRowElevation + i * rowVerticalStep;
        dummy.position.set(Math.cos(rad) * r, elev + 0.03, Math.sin(rad) * r);
        dummy.rotation.set(0, -rad, 0);
        dummy.updateMatrix();
        stairStepInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(Math.cos(rad) * (r - 0.34), elev + 0.06, Math.sin(rad) * (r - 0.34));
        dummy.updateMatrix();
        stairLedInst.setMatrixAt(idx, dummy.matrix);
        idx += 1;
      }
    }
    stairStepInst.instanceMatrix.needsUpdate = true;
    stairLedInst.instanceMatrix.needsUpdate = true;
    westGroup.add(stairStepInst, stairLedInst);

    // TECHO BLANCO ARQUITECTÓNICO ICÓNICO con 5 aletas triangulares + borde celeste iluminado
    const roofGroup = new THREE.Group();
    roofGroup.position.set(-(outerRadius - 5.2), topHeight + 3.6, 0);

    const whiteRoofMat = new THREE.MeshStandardMaterial({
      color: '#e6edf6',
      roughness: 0.36,
      metalness: 0.32,
    });
    const roofSpanZ = 31.0;
    const roofDepthX = 14.5;

    const roofSlab = new THREE.Mesh(
      new THREE.BoxGeometry(roofDepthX, 0.34, roofSpanZ),
      whiteRoofMat
    );
    roofSlab.rotation.z = -0.1;
    roofSlab.castShadow = true;
    roofGroup.add(roofSlab);

    // Alero celeste luminoso característico de la Tribuna Azul
    const cyanTrimMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.75,
      roughness: 0.3,
    });
    const cyanTrim = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.38, 7.6), cyanTrimMat);
    cyanTrim.position.set(5.6, -0.58, 11.4);
    cyanTrim.rotation.z = -0.1;
    roofGroup.add(cyanTrim);

    // 5 Aletas triangulares estructurales
    const finShape = new THREE.Shape();
    finShape.moveTo(-7.1, 0);
    finShape.lineTo(4.2, 0);
    finShape.lineTo(-6.8, 3.8);
    finShape.closePath();

    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.38, bevelEnabled: false });
    finGeo.translate(0, 0, -0.19);

    for (const fz of [-12.6, -6.3, 0, 6.3, 12.6]) {
      const fin = new THREE.Mesh(finGeo, whiteRoofMat);
      fin.position.set(-0.2, 0.1, fz);
      fin.rotation.z = -0.1;
      roofGroup.add(fin);
    }

    // Tira LED cálida discreta bajo el techo blanco (0 costo de PointLight)
    const underRoofLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, roofSpanZ - 2.0), goldLedMat);
    underRoofLed.position.set(4.2, -0.35, 0);
    roofGroup.add(underRoofLed);

    westGroup.add(roofGroup);
    this.group.add(westGroup);
  }

  private build28RowEastGrandstand(goldLedMat: THREE.MeshStandardMaterial): void {
    const {
      eastArcCenterX,
      arcCenterZ,
      firstRowRadius,
      rowRadialStep,
      firstRowElevation,
      rowVerticalStep,
    } = VENUE_DIMENSIONS;

    const eastGroup = new THREE.Group();
    eastGroup.position.set(eastArcCenterX, 0, arcCenterZ);

    // Hormigón arquitectónico oscuro elegante (estética nocturna de lujo)
    const concreteEvenMat = new THREE.MeshStandardMaterial({
      color: '#1e202b',
      roughness: 0.68,
      metalness: 0.22,
    });
    const concreteOddMat = new THREE.MeshStandardMaterial({
      color: '#272a38',
      roughness: 0.64,
      metalness: 0.24,
    });
    const darkBackMat = new THREE.MeshStandardMaterial({
      color: '#14161f',
      roughness: 0.72,
      metalness: 0.28,
    });

    // 28 filas curvas exactas fusionadas en 2 draw calls para 60 FPS fluidos
    const eastEvenGeos: THREE.BufferGeometry[] = [];
    const eastOddGeos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < GRANDSTAND_ROW_COUNT; i++) {
      const innerR = firstRowRadius - 0.36 + i * rowRadialStep;
      const outerR = innerR + rowRadialStep + 0.04;
      const elev = firstRowElevation + i * rowVerticalStep;
      const geo = createArcTierGeometry(innerR, outerR, -26, 26, elev, 28);
      geo.translate(0, elev, 0);
      if (i % 2 === 0) eastEvenGeos.push(geo);
      else eastOddGeos.push(geo);
    }
    const mergedEastEven = mergeGeometries(eastEvenGeos, false);
    const mergedEastOdd = mergeGeometries(eastOddGeos, false);
    eastEvenGeos.forEach((g) => g.dispose());
    eastOddGeos.forEach((g) => g.dispose());
    if (mergedEastEven) eastGroup.add(new THREE.Mesh(mergedEastEven, concreteEvenMat));
    if (mergedEastOdd) eastGroup.add(new THREE.Mesh(mergedEastOdd, concreteOddMat));

    const outerRadius = firstRowRadius + GRANDSTAND_ROW_COUNT * rowRadialStep;
    const topHeight = firstRowElevation + GRANDSTAND_ROW_COUNT * rowVerticalStep + 1.2;

    const backWall = new THREE.Mesh(
      createArcTierGeometry(outerRadius - 0.1, outerRadius + 0.8, -26, 26, topHeight, 32),
      darkBackMat
    );
    backWall.position.y = topHeight;
    eastGroup.add(backWall);

    // Barandal delantero de vidrio templado con matiz carmesí + filete LED dorado
    const frontGlass = new THREE.Mesh(
      createArcTierGeometry(firstRowRadius - 0.62, firstRowRadius - 0.44, -26, 26, 1.1, 32),
      new THREE.MeshStandardMaterial({
        color: '#b80d1a',
        roughness: 0.15,
        metalness: 0.7,
        transparent: true,
        opacity: 0.3,
      })
    );
    frontGlass.position.y = firstRowElevation + 1.1;
    eastGroup.add(frontGlass);

    const frontLed = new THREE.Mesh(
      createArcTierGeometry(firstRowRadius - 0.64, firstRowRadius - 0.42, -26, 26, 0.09, 32),
      goldLedMat
    );
    frontLed.position.y = firstRowElevation + 0.08;
    eastGroup.add(frontLed);

    // 2 Escaleras radiales iluminadas con LED dorado en las 28 filas
    const stairStepGeo = new THREE.BoxGeometry(0.76, 0.06, 1.85);
    const stairLedGeo = new THREE.BoxGeometry(0.08, 0.05, 1.65);
    const stairDegs = [-10.2, 10.2];
    const totalSteps = stairDegs.length * GRANDSTAND_ROW_COUNT;

    const stairStepInst = new THREE.InstancedMesh(
      stairStepGeo,
      new THREE.MeshStandardMaterial({ color: '#1b1d29', roughness: 0.7 }),
      totalSteps
    );
    const stairLedInst = new THREE.InstancedMesh(stairLedGeo, goldLedMat, totalSteps);
    const dummy = new THREE.Object3D();
    let idx = 0;

    for (const deg of stairDegs) {
      const rad = (deg * Math.PI) / 180;
      for (let i = 0; i < GRANDSTAND_ROW_COUNT; i++) {
        const r = firstRowRadius + i * rowRadialStep;
        const elev = firstRowElevation + i * rowVerticalStep;
        dummy.position.set(Math.cos(rad) * r, elev + 0.03, Math.sin(rad) * r);
        dummy.rotation.set(0, -rad, 0);
        dummy.updateMatrix();
        stairStepInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(Math.cos(rad) * (r - 0.34), elev + 0.06, Math.sin(rad) * (r - 0.34));
        dummy.updateMatrix();
        stairLedInst.setMatrixAt(idx, dummy.matrix);
        idx += 1;
      }
    }
    stairStepInst.instanceMatrix.needsUpdate = true;
    stairLedInst.instanceMatrix.needsUpdate = true;
    eastGroup.add(stairStepInst, stairLedInst);

    // CABINA CENTRAL DE PRENSA / TRANSMISIÓN con ventanal cálido iluminado en la corona superior
    const cabinGroup = new THREE.Group();
    cabinGroup.position.set(outerRadius + 0.4, topHeight - 0.8, 0);

    const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, 11.5), concreteOddMat);
    cabinBody.position.set(1.2, 2.2, 0);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.42, 12.6), darkBackMat);
    cabinRoof.position.set(0.9, 4.6, 0);
    const cabinGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 1.8, 9.4),
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    cabinGlass.position.set(-1.42, 2.7, 0);
    const sideAnnex = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 5.2), concreteEvenMat);
    sideAnnex.position.set(1.4, 1.4, -8.2);

    cabinGroup.add(cabinBody, cabinRoof, cabinGlass, sideAnnex);
    eastGroup.add(cabinGroup);

    this.group.add(eastGroup);
  }

  private buildFloodlightTowers(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#252a38',
      roughness: 0.45,
      metalness: 0.85,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#11141f',
      roughness: 0.42,
      metalness: 0.85,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#ef4444', toneMapped: false });
    const sharedPanelMat = new THREE.MeshStandardMaterial({
      color: '#fff4dc',
      emissive: '#e8b658',
      emissiveIntensity: 2.5,
      toneMapped: false,
    });
    this.towerPanelMats.push(sharedPanelMat);

    // Fusionar toda la celosía de acero de las 4 torres en 1 solo draw call (ahorra 43 draw calls)
    const steelParts: THREE.BufferGeometry[] = [];
    const headParts: THREE.BufferGeometry[] = [];
    const panelParts: THREE.BufferGeometry[] = [];
    const beaconParts: THREE.BufferGeometry[] = [];
    const h = 30.0;
    const mat4 = new THREE.Matrix4();
    const rotYMat = new THREE.Matrix4();
    const rotXMat = new THREE.Matrix4();
    const transMat = new THREE.Matrix4();

    for (const tower of FLOODLIGHT_TOWERS) {
      const towerMat = new THREE.Matrix4()
        .makeTranslation(tower.x, 0, tower.z)
        .multiply(rotYMat.makeRotationY(tower.rotY));

      for (const ox of [-0.52, 0.52]) {
        for (const oz of [-0.52, 0.52]) {
          const post = new THREE.BoxGeometry(0.15, h, 0.15);
          post.translate(ox, h / 2, oz);
          post.applyMatrix4(towerMat);
          steelParts.push(post);
        }
      }
      for (let y = 4; y <= h; y += 4) {
        const ring = new THREE.BoxGeometry(1.2, 0.14, 1.2);
        ring.translate(0, y, 0);
        ring.applyMatrix4(towerMat);
        steelParts.push(ring);
      }

      const headLocal = transMat
        .makeTranslation(0, h + 0.8, 0.4)
        .multiply(rotXMat.makeRotationX(0.4));
      const head = new THREE.BoxGeometry(5.2, 2.8, 0.44);
      head.applyMatrix4(mat4.copy(towerMat).multiply(headLocal));
      headParts.push(head);

      const panelLocal = transMat
        .makeTranslation(0, h + 0.72, 0.66)
        .multiply(rotXMat.makeRotationX(0.4));
      const panel = new THREE.PlaneGeometry(4.6, 2.2);
      panel.applyMatrix4(mat4.copy(towerMat).multiply(panelLocal));
      panelParts.push(panel);

      const beacon = new THREE.SphereGeometry(0.22, 10, 10);
      beacon.translate(0, h + 2.4, 0);
      beacon.applyMatrix4(towerMat);
      beaconParts.push(beacon);
    }

    const mergedSteel = mergeGeometries(steelParts, false);
    const mergedHeads = mergeGeometries(headParts, false);
    const mergedPanels = mergeGeometries(panelParts, false);
    const mergedBeacons = mergeGeometries(beaconParts, false);
    steelParts.forEach((g) => g.dispose());
    headParts.forEach((g) => g.dispose());
    panelParts.forEach((g) => g.dispose());
    beaconParts.forEach((g) => g.dispose());

    if (mergedSteel) this.group.add(new THREE.Mesh(mergedSteel, steelMat));
    if (mergedHeads) this.group.add(new THREE.Mesh(mergedHeads, headMat));
    if (mergedPanels) this.group.add(new THREE.Mesh(mergedPanels, sharedPanelMat));
    if (mergedBeacons) this.group.add(new THREE.Mesh(mergedBeacons, beaconMat));
  }

  setShowMode(enabled: boolean): void {
    const duration = 1.45;
    const ease = 'power2.inOut';

    gsap.to(this.ambientLight, {
      intensity: enabled ? 0.16 : this.isMobile ? 0.65 : 0.48,
      duration,
      ease,
    });
    gsap.to(this.hemiLight, {
      intensity: enabled ? 0.18 : this.isMobile ? 0.88 : 0.72,
      duration,
      ease,
    });
    gsap.to(this.moonDirLight, {
      intensity: enabled ? 0.28 : this.isMobile ? 1.15 : 1.05,
      duration,
      ease,
    });
    gsap.to(this.fillDirLight, {
      intensity: enabled ? 0.14 : this.isMobile ? 0.42 : 0.48,
      duration,
      ease,
    });
    for (const mat of this.towerPanelMats) {
      gsap.to(mat, { emissiveIntensity: enabled ? 0.35 : 2.5, duration, ease });
    }
    for (const mat of this.goldTrimMats) {
      gsap.to(mat, { emissiveIntensity: enabled ? 2.2 : 1.45, duration, ease });
    }
  }

  update(elapsedTime: number): void {
    this.starfield.rotation.y = elapsedTime * 0.0035;
  }

  dispose(): void {
    this.grassTexture.dispose();
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
