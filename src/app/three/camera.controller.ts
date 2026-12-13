import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import gsap from 'gsap';
import { VENUE_DIMENSIONS } from '../data/seating.data';
import { CameraMode, SeatItem } from '../models/concert.models';

export class VenueCameraController {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;

  private isAnimating = false;
  private activeTween: gsap.core.Tween | null = null;
  private currentMode: CameraMode = 'overview';
  private currentSeatId: string | null = null;
  private onTransitioning?: (transitioning: boolean) => void;

  // Vectores reutilizables para evitar allocs por frame
  private readonly startPos = new THREE.Vector3();
  private readonly endPos = new THREE.Vector3();
  private readonly startLook = new THREE.Vector3();
  private readonly endLook = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    aspect: number,
    onTransitioning?: (transitioning: boolean) => void
  ) {
    this.onTransitioning = onTransitioning;

    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.08, 720);
    // En pantallas verticales (móviles), iniciar ligeramente más alejado para encuadrar todo el estadio
    const portraitScale = aspect < 0.85 ? 1.38 : 1.0;
    const [ox, oy, oz] = VENUE_DIMENSIONS.overviewCameraPos;
    this.camera.position.set(ox * portraitScale, oy * portraitScale, oz * portraitScale);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 1.25;
    this.controls.panSpeed = 0.85;
    this.controls.minDistance = 12.0;
    this.controls.maxDistance = 240.0;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minAzimuthAngle = -Infinity;
    this.controls.maxAzimuthAngle = Infinity;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.45;
    this.controls.target.set(...VENUE_DIMENSIONS.overviewTarget);
    this.controls.update();

    // Pausar auto-rotación al instante en que el usuario interactúa para nunca pelear con él
    this.controls.addEventListener('start', () => {
      this.controls.autoRotate = false;
    });
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  transitionTo(mode: CameraMode, activeSeat: SeatItem | null): void {
    const nextSeatId = mode === 'seat' ? (activeSeat?.id ?? null) : null;
    if (this.currentMode === mode && this.currentSeatId === nextSeatId) return;

    const prevMode = this.currentMode;
    this.currentMode = mode;
    this.currentSeatId = nextSeatId;

    if (prevMode === 'overview' && mode === 'overview') return;

    if (this.activeTween) {
      this.activeTween.kill();
      this.activeTween = null;
    }

    const isSeatView = mode === 'seat' && activeSeat !== null;
    const isStageView = mode === 'stage';

    let destFov = 46;
    let finalControlsTarget: THREE.Vector3;

    if (isSeatView && activeSeat) {
      const [ex, ey, ez] = activeSeat.eyePosition;
      const [sx, sy, sz] = VENUE_DIMENSIONS.stageCenterTarget;

      this.endPos.set(ex, ey, ez);
      this.endLook.set(sx, activeSeat.type === 'standing' ? sy + 0.5 : sy, sz);
      destFov = activeSeat.type === 'standing' ? 62 : 56;

      const forward = this.endLook.clone().sub(this.endPos).normalize();
      finalControlsTarget = this.endPos.clone().addScaledVector(forward, 0.08);
    } else if (isStageView) {
      // Toma cinemática cercana girando suavemente alrededor del Escenario 360° y Luis Vega
      this.endPos.set(-14.5, 9.2, 16.5);
      this.endLook.set(...VENUE_DIMENSIONS.stageCenterTarget);
      destFov = 50;
      finalControlsTarget = this.endLook.clone();
    } else {
      const portraitScale = this.camera.aspect < 0.85 ? 1.38 : 1.0;
      const [ox, oy, oz] = VENUE_DIMENSIONS.overviewCameraPos;
      this.endPos.set(ox * portraitScale, oy * portraitScale, oz * portraitScale);
      this.endLook.set(...VENUE_DIMENSIONS.overviewTarget);
      destFov = 46;
      finalControlsTarget = this.endLook.clone();
    }

    this.startPos.copy(this.camera.position);
    const currentForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    if (prevMode === 'seat') {
      this.startLook.copy(this.camera.position).addScaledVector(currentForward, 16);
    } else {
      this.startLook.copy(this.controls.target);
    }

    // Arco parabólico vertical suave al volar entre zonas lejanas (como un dron cinematográfico)
    const flightDistance = this.startPos.distanceTo(this.endPos);
    const arcLift =
      isSeatView && prevMode === 'seat'
        ? Math.min(flightDistance * 0.24, 16)
        : Math.min(flightDistance * 0.09, 7);

    const startFov = this.camera.fov;
    const progress = { t: 0 };

    this.isAnimating = true;
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.onTransitioning?.(true);

    this.activeTween = gsap.to(progress, {
      t: 1,
      duration: Math.min(1.22, Math.max(0.72, flightDistance * 0.014)),
      ease: 'power3.inOut',
      onUpdate: () => {
        const u = progress.t;
        this.tmpPos.lerpVectors(this.startPos, this.endPos, u);
        this.tmpPos.y += Math.sin(u * Math.PI) * arcLift;

        this.tmpLook.lerpVectors(this.startLook, this.endLook, u);

        this.camera.position.copy(this.tmpPos);
        this.camera.lookAt(this.tmpLook);
        this.camera.fov = startFov + (destFov - startFov) * u;
        this.camera.updateProjectionMatrix();
      },
      onComplete: () => {
        this.camera.position.copy(this.endPos);
        this.camera.fov = destFov;
        this.camera.updateProjectionMatrix();

        if (isSeatView) {
          this.controls.target.copy(finalControlsTarget);
          this.controls.minAzimuthAngle = -Infinity;
          this.controls.maxAzimuthAngle = Infinity;
          this.controls.minPolarAngle = Math.PI * 0.24;
          this.controls.maxPolarAngle = Math.PI * 0.78;
          this.controls.minDistance = 0.05;
          this.controls.maxDistance = 0.12;
          this.controls.enableZoom = false;
          this.controls.enablePan = false;
          this.controls.rotateSpeed = -0.52;
          this.controls.autoRotate = false;
        } else if (isStageView) {
          this.controls.target.copy(finalControlsTarget);
          this.controls.minAzimuthAngle = -Infinity;
          this.controls.maxAzimuthAngle = Infinity;
          this.controls.minPolarAngle = 0.25;
          this.controls.maxPolarAngle = Math.PI * 0.49;
          this.controls.minDistance = 12.0;
          this.controls.maxDistance = 90.0;
          this.controls.enableZoom = true;
          this.controls.enablePan = false;
          this.controls.rotateSpeed = 0.72;
          this.controls.autoRotate = true;
          this.controls.autoRotateSpeed = 0.55;
        } else {
          this.controls.target.copy(finalControlsTarget);
          this.controls.minAzimuthAngle = -Infinity;
          this.controls.maxAzimuthAngle = Infinity;
          this.controls.minPolarAngle = 0.16;
          this.controls.maxPolarAngle = Math.PI * 0.46;
          this.controls.minDistance = 12.0;
          this.controls.maxDistance = 240.0;
          this.controls.enableZoom = true;
          this.controls.enablePan = true;
          this.controls.panSpeed = 0.75;
          this.controls.rotateSpeed = 0.72;
          this.controls.autoRotate = false;
        }

        this.controls.update();
        this.isAnimating = false;
        this.controls.enabled = true;
        this.onTransitioning?.(false);
      },
    });
  }

  update(): void {
    if (this.isAnimating) return;

    this.controls.update();

    if (this.currentMode === 'overview') {
      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -55, 55);
      this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.5, 22);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -65, 65);

      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 3.0, 210);
    }
  }

  dispose(): void {
    if (this.activeTween) {
      this.activeTween.kill();
      this.activeTween = null;
    }
    this.controls.dispose();
  }
}
