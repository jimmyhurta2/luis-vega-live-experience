import * as THREE from 'three';

interface Spark {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
  age: number;
  maxAge: number;
  size: number;
  drag: number;
  twinklePhase: number;
}

interface Rocket {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetY: number;
  palette: [THREE.Color, THREE.Color];
  trailTimer: number;
}

const MAX_SPARKS = 4400;

// Paleta oficial "Estadio Cantina 360": Rojo Carmesí, Dorado Champán y Blanco Marfil
const PALETTES: Array<[string, string]> = [
  ['#f3cb78', '#dc1c26'], // Dorado champán y rojo carmesí
  ['#e11d2a', '#fdf2d6'], // Carmesí brillante y blanco marfil
  ['#fff8eb', '#e5b454'], // Blanco perla y oro antiguo
  ['#b80d1a', '#f3cb78'], // Vino profundo y champán
  ['#fde68a', '#c8141f'], // Oro luminoso y escarlata
];

/**
 * Sistema de fuegos artificiales 3D de alto rendimiento (1 solo draw call con ShaderMaterial):
 * - Cohetes ascendentes con estela dorada lanzados desde el perímetro del estadio 360°
 * - Explosiones esféricas tipo crisantemo / sauce con gravedad, arrastre aéreo y centelleo final
 * - Destellos dinámicos de luz en el cielo nocturno que reflejan sobre las 300 mesas y las 28 filas
 */
export class FireworksManager {
  readonly group = new THREE.Group();

  private readonly maxSparks: number;
  private readonly isMobile: boolean;
  private readonly sparks: Spark[] = [];
  private readonly rockets: Rocket[] = [];
  private sparkCursor = 0;

  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly points: THREE.Points;

  private readonly flashLightA: THREE.PointLight | null;
  private activeSparkCount = 0;

  private autoMode = false;
  private nextLaunchCooldown = 0;
  private lastTime = 0;

  constructor(isMobile = false) {
    this.isMobile = isMobile;
    this.maxSparks = isMobile ? 1600 : MAX_SPARKS;
    this.positions = new Float32Array(this.maxSparks * 3);
    this.colors = new Float32Array(this.maxSparks * 3);
    this.sizes = new Float32Array(this.maxSparks);
    this.alphas = new Float32Array(this.maxSparks);

    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -500,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        age: 0,
        maxAge: 1,
        size: 1,
        drag: 0.96,
        twinklePhase: 0,
      });
      this.positions[i * 3 + 1] = -500;
      this.alphas[i] = 0;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (340.0 / max(-mvPosition.z, 1.0)), 1.5, 42.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float hot = pow(core, 2.6);
          vec3 finalCol = mix(vColor, vec3(1.0, 0.98, 0.92), hot * 0.65);
          gl_FragColor = vec4(finalCol, core * core * vAlpha);
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    if (!isMobile) {
      this.flashLightA = new THREE.PointLight('#f3cb78', 0, 145, 1.4);
      this.group.add(this.flashLightA);
    } else {
      this.flashLightA = null;
    }
  }

  setShowMode(enabled: boolean): void {
    const turningOn = enabled && !this.autoMode;
    this.autoMode = enabled;
    if (turningOn) {
      // Salva inaugural de 3 fuegos artificiales al instante de pulsar "Simular Show"
      this.launchSalvo(3);
      this.nextLaunchCooldown = 1.6;
    }
  }

  /**
   * Dispara una salva festiva inmediata (puede invocarse desde el botón "Fuegos" en cualquier momento).
   */
  launchSalvo(count = 4): void {
    for (let i = 0; i < count; i++) {
      this.spawnRocket();
    }
  }

  private spawnRocket(): void {
    // Lanzar desde el perímetro ovalado o alrededor de las torres para lucir espectacular en 360°
    const angle = Math.random() * Math.PI * 2;
    const rx = 28 + Math.random() * 18;
    const rz = 32 + Math.random() * 20;
    const startX = Math.cos(angle) * rx;
    const startZ = -2 + Math.sin(angle) * rz;

    const targetY = 30 + Math.random() * 20;
    const palHex = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    const palette: [THREE.Color, THREE.Color] = [
      new THREE.Color(palHex[0]),
      new THREE.Color(palHex[1]),
    ];

    this.rockets.push({
      x: startX,
      y: 2.5,
      z: startZ,
      vx: -startX * 0.08 + (Math.random() - 0.5) * 3.5,
      vy: 28 + Math.random() * 9,
      vz: -startZ * 0.08 + (Math.random() - 0.5) * 3.5,
      targetY,
      palette,
      trailTimer: 0,
    });
  }

  private allocateSpark(): Spark {
    const s = this.sparks[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.maxSparks;
    if (!s.active) {
      this.activeSparkCount += 1;
    }
    return s;
  }

  private explodeRocket(rocket: Rocket): void {
    const [primary, secondary] = rocket.palette;
    const count = this.isMobile
      ? 48 + Math.floor(Math.random() * 20)
      : 95 + Math.floor(Math.random() * 45);
    const baseSpeed = 11 + Math.random() * 7;

    if (this.flashLightA) {
      this.flashLightA.position.set(rocket.x, rocket.y, rocket.z);
      this.flashLightA.color.copy(primary);
      this.flashLightA.intensity = 160;
    }

    // Núcleo de destello + partículas esféricas 3D
    for (let i = 0; i < count; i++) {
      const s = this.allocateSpark();
      // Distribución esférica uniforme con ligera variación orgánica
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);

      const isInnerCore = i < 20;
      const speed = isInnerCore
        ? baseSpeed * (0.35 + Math.random() * 0.25)
        : baseSpeed * (0.72 + Math.random() * 0.42);

      const sinPhi = Math.sin(phi);
      s.active = true;
      s.x = rocket.x;
      s.y = rocket.y;
      s.z = rocket.z;
      s.vx = sinPhi * Math.cos(theta) * speed;
      s.vy = Math.cos(phi) * speed;
      s.vz = sinPhi * Math.sin(theta) * speed;

      const c = isInnerCore || i % 3 === 0 ? primary : secondary;
      s.r = c.r;
      s.g = c.g;
      s.b = c.b;
      s.age = 0;
      s.maxAge = 1.65 + Math.random() * 1.15;
      s.size = isInnerCore ? 3.4 : 2.3 + Math.random() * 2.0;
      s.drag = 0.968 - Math.random() * 0.012;
      s.twinklePhase = Math.random() * Math.PI * 2;
    }
  }

  update(elapsedTime: number): void {
    const dt = Math.min(Math.max(elapsedTime - this.lastTime, 0.001), 0.05);
    this.lastTime = elapsedTime;

    // Salida rápida O(1): 0 costo de CPU/GPU cuando no hay fuegos activos
    if (!this.autoMode && this.rockets.length === 0 && this.activeSparkCount === 0) {
      if (this.flashLightA && this.flashLightA.intensity > 0) {
        this.flashLightA.intensity = 0;
      }
      this.points.visible = false;
      return;
    }
    this.points.visible = true;

    // 1. Lanzamiento continuo durante "Simular Show"
    if (this.autoMode) {
      this.nextLaunchCooldown -= dt;
      if (this.nextLaunchCooldown <= 0) {
        const salvoSize = Math.random() < 0.35 ? 2 : 1;
        for (let k = 0; k < salvoSize; k++) {
          this.spawnRocket();
        }
        this.nextLaunchCooldown = 0.95 + Math.random() * 0.95;
      }
    }

    // 2. Actualizar cohetes ascendentes y sus estelas doradas
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.vy -= 8.8 * dt;
      r.trailTimer += dt;

      if (r.trailTimer > 0.018) {
        r.trailTimer = 0;
        const trail = this.allocateSpark();
        trail.active = true;
        trail.x = r.x + (Math.random() - 0.5) * 0.25;
        trail.y = r.y;
        trail.z = r.z + (Math.random() - 0.5) * 0.25;
        trail.vx = (Math.random() - 0.5) * 1.2;
        trail.vy = -2.0 - Math.random() * 1.5;
        trail.vz = (Math.random() - 0.5) * 1.2;
        trail.r = 1.0;
        trail.g = 0.86;
        trail.b = 0.48;
        trail.age = 0;
        trail.maxAge = 0.42;
        trail.size = 2.1;
        trail.drag = 0.94;
        trail.twinklePhase = 0;
      }

      if (r.y >= r.targetY || r.vy <= 2.0) {
        this.explodeRocket(r);
        this.rockets.splice(i, 1);
      }
    }

    // 3. Atenuar suavemente destello de luz en el cielo
    if (this.flashLightA) {
      if (this.flashLightA.intensity > 0.1) this.flashLightA.intensity *= Math.pow(0.08, dt);
      else this.flashLightA.intensity = 0;
    }

    // 4. Física de chispas (arrastre + gravedad + centelleo al final)
    if (this.activeSparkCount === 0) return;

    let anyDirty = false;
    const dragStep = dt * 60;

    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;

      anyDirty = true;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.activeSparkCount = Math.max(0, this.activeSparkCount - 1);
        this.alphas[i] = 0;
        this.positions[i * 3 + 1] = -500;
        continue;
      }

      const damping = Math.pow(s.drag, dragStep);
      s.vx *= damping;
      s.vy = s.vy * damping - 5.4 * dt;
      s.vz *= damping;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      const lifeT = s.age / s.maxAge;
      const fade = Math.pow(1 - lifeT, 1.45);
      const twinkle = lifeT > 0.55 ? 0.55 + 0.45 * Math.sin(elapsedTime * 28 + s.twinklePhase) : 1.0;

      const i3 = i * 3;
      this.positions[i3] = s.x;
      this.positions[i3 + 1] = s.y;
      this.positions[i3 + 2] = s.z;
      this.colors[i3] = s.r;
      this.colors[i3 + 1] = s.g;
      this.colors[i3 + 2] = s.b;
      this.sizes[i] = s.size * (1 - lifeT * 0.45);
      this.alphas[i] = fade * twinkle;
    }

    if (anyDirty) {
      (this.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes['aColor'] as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes['aSize'] as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes['aAlpha'] as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
