import * as THREE from 'three';
import { CSS3DObject, CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { CONCERT_CONFIG } from '../config/concert.config';
import { CameraMode, HoveredTooltipState, SeatItem } from '../models/concert.models';
import { OpenAirStageController, StageScreenSpec } from './stage.builder';
import { OpenAirVenueBuilder } from './venue.builder';
import { SeatsManager } from './seats.manager';
import { VenueCameraController } from './camera.controller';
import { FireworksManager } from './fireworks.manager';
import { detectMobilePerformanceMode } from './performance.profile';

export interface VenueEngineCallbacks {
  onSeatClick: (seat: SeatItem) => void;
  onHoverChange: (tooltip: HoveredTooltipState | null) => void;
  onTransitioningChange: (transitioning: boolean) => void;
}

/**
 * Motor 3D puro en Three.js desacoplado de NgZone.
 * Combina WebGLRenderer (con alpha cutout en la pantalla) + CSS3DRenderer (video de YouTube 3D real)
 * para lograr oclusión 3D auténtica, 60 FPS estables y cero interferencia con OrbitControls.
 */
export class VenueEngine {
  private readonly isMobile: boolean;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly css3dRenderer: CSS3DRenderer | null;
  private readonly scene: THREE.Scene;
  private readonly cssScene: THREE.Scene;
  private readonly cameraController: VenueCameraController;
  private readonly venueBuilder: OpenAirVenueBuilder;
  private readonly stageController: OpenAirStageController;
  private readonly seatsManager: SeatsManager;
  private readonly fireworksManager: FireworksManager;
  private readonly callbacks: VenueEngineCallbacks;

  // 4 pantallas CSS3D para el video de YouTube en los 4 lados del escenario 360°
  private readonly youtubeScreens: Array<{
    spec: StageScreenSpec;
    wrapper: HTMLDivElement;
    iframe: HTMLIFrameElement | null;
    lastVisible: boolean;
  }> = [];
  private isShowActive = false;
  private isMuted = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver;

  private animationFrameId: number | null = null;
  private isDisposed = false;
  private isPointerDown = false;
  private pointerDownPos = { x: 0, y: 0 };
  private currentHoveredSeat: SeatItem | null = null;
  private lastHoverEmit = { id: '', x: -999, y: -999 };
  private lastRaycastMs = 0;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private currentDpr = 1;
  private lastFrameMs = 0;
  private slowFramesCount = 0;

  constructor(
    container: HTMLElement,
    initialSeats: SeatItem[],
    callbacks: VenueEngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isMobile = detectMobilePerformanceMode();

    this.viewportWidth = Math.max(container.clientWidth, 1);
    this.viewportHeight = Math.max(container.clientHeight, 1);

    const needsCss3d = Boolean(CONCERT_CONFIG.stageYoutubeId);

    // 1. Capa CSS3D solo si se usa YouTube (desactivada con video local para máxima velocidad)
    this.cssScene = new THREE.Scene();
    if (needsCss3d) {
      this.css3dRenderer = new CSS3DRenderer();
      this.css3dRenderer.setSize(this.viewportWidth, this.viewportHeight);
      const cssDom = this.css3dRenderer.domElement;
      cssDom.style.position = 'absolute';
      cssDom.style.inset = '0';
      cssDom.style.zIndex = '0';
      cssDom.style.pointerEvents = 'none';
      cssDom.style.overflow = 'hidden';
      container.appendChild(cssDom);
      this.createYoutubeStageObjects();
    } else {
      this.css3dRenderer = null;
    }

    // 2. Capa WebGL optimizada (opaca sin alpha cuando usamos video local; DPR=1 y sin MSAA en móvil)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      alpha: needsCss3d,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (needsCss3d) {
      this.renderer.setClearColor(0x000000, 0);
    }
    this.currentDpr = this.isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    // Sombras suaves en PC horneadas 1 sola vez (autoUpdate = false) porque el estadio y mesas son estáticos:
    // misma nitidez 2048px con 0 costo por frame en GPU!
    this.renderer.shadowMap.enabled = !this.isMobile;
    if (!this.isMobile) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    const webglDom = this.renderer.domElement;
    webglDom.style.position = 'absolute';
    webglDom.style.inset = '0';
    webglDom.style.zIndex = '1';
    webglDom.style.display = 'block';
    webglDom.style.width = '100%';
    webglDom.style.height = '100%';
    webglDom.style.touchAction = 'none';
    container.appendChild(webglDom);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090205');
    this.scene.fog = new THREE.FogExp2('#140307', 0.0022);

    this.cameraController = new VenueCameraController(
      webglDom,
      this.viewportWidth / this.viewportHeight,
      callbacks.onTransitioningChange
    );

    this.venueBuilder = new OpenAirVenueBuilder(this.isMobile);
    this.stageController = new OpenAirStageController(this.isMobile);
    this.seatsManager = new SeatsManager(initialSeats, this.isMobile);
    this.fireworksManager = new FireworksManager(this.isMobile);

    this.scene.add(this.venueBuilder.group);
    this.scene.add(this.stageController.group);
    this.scene.add(this.seatsManager.group);
    this.scene.add(this.fireworksManager.group);

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  /**
   * Crea los 4 planos CSS3D alineados exactamente con las 4 pantallas LED 360° (Sur, Norte, Oeste y Este).
   */
  private createYoutubeStageObjects(): void {
    const screenW = OpenAirStageController.YOUTUBE_SCREEN_WIDTH;
    const screenH = OpenAirStageController.YOUTUBE_SCREEN_HEIGHT;
    const domW = this.isMobile ? 640 : 960;
    const domH = Math.round((domW * screenH) / screenW);
    const scale = screenW / domW;

    for (const spec of OpenAirStageController.YOUTUBE_SCREENS) {
      const wrapper = document.createElement('div');
      wrapper.style.width = `${domW}px`;
      wrapper.style.height = `${domH}px`;
      wrapper.style.backgroundColor = '#04050a';
      wrapper.style.overflow = 'hidden';
      wrapper.style.position = 'relative';
      wrapper.style.opacity = '0';
      wrapper.style.pointerEvents = 'none';
      wrapper.style.backfaceVisibility = 'hidden';
      wrapper.style.webkitBackfaceVisibility = 'hidden';

      const cssObject = new CSS3DObject(wrapper);
      cssObject.position.set(...spec.worldPos);
      cssObject.rotation.y = spec.rotY;
      cssObject.scale.set(scale, scale, scale);
      this.cssScene.add(cssObject);

      this.youtubeScreens.push({
        spec,
        wrapper,
        iframe: null,
        lastVisible: false,
      });
    }
  }

  private mountYoutubeIframes(): void {
    const videoId = CONCERT_CONFIG.stageYoutubeId;
    if (!videoId) return;

    this.unmountYoutubeIframes();

    const origin = encodeURIComponent(window.location.origin);
    const iframeW = this.isMobile ? 640 : 960;
    const iframeH = this.isMobile ? 360 : 540;
    for (const entry of this.youtubeScreens) {
      // Solo la pantalla principal (hasAudio: true) lleva sonido para evitar eco entre las 4 caras
      const muteParam = entry.spec.hasAudio ? (this.isMuted ? 1 : 0) : 1;
      const iframe = document.createElement('iframe');
      iframe.src =
        `https://www.youtube.com/embed/${videoId}` +
        `?autoplay=1&mute=${muteParam}&loop=1&playlist=${videoId}` +
        `&rel=0&modestbranding=1&playsinline=1&controls=0&iv_load_policy=3&enablejsapi=1&origin=${origin}`;
      iframe.title = `${CONCERT_CONFIG.artist} - ${entry.spec.id}`;
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.style.border = '0';
      iframe.style.position = 'absolute';
      iframe.style.left = '0';
      iframe.style.top = '50%';
      iframe.style.width = `${iframeW}px`;
      iframe.style.height = `${iframeH}px`;
      iframe.style.transform = 'translateY(-50%)';
      iframe.style.pointerEvents = 'none';

      entry.wrapper.appendChild(iframe);
      entry.iframe = iframe;
      entry.lastVisible = false;
    }

    this.updateYoutubeScreenVisibility();
  }

  private unmountYoutubeIframes(): void {
    for (const entry of this.youtubeScreens) {
      entry.wrapper.style.opacity = '0';
      entry.lastVisible = false;
      if (entry.iframe) {
        entry.iframe.src = 'about:blank';
        entry.iframe.remove();
        entry.iframe = null;
      }
    }
  }

  /**
   * Oculta automáticamente con opacity=0 las caras traseras de espaldas a la cámara
   * para evitar que una pantalla trasera se filtre por el cutout de la delantera (manteniendo el audio activo).
   */
  private updateYoutubeScreenVisibility(): void {
    const camPos = this.cameraController.camera.position;
    for (const entry of this.youtubeScreens) {
      const [sx, sy, sz] = entry.spec.worldPos;
      const [nx, ny, nz] = entry.spec.normal;
      const dot = (camPos.x - sx) * nx + (camPos.y - sy) * ny + (camPos.z - sz) * nz;
      const shouldShow = dot > 0.01;
      if (shouldShow !== entry.lastVisible) {
        entry.lastVisible = shouldShow;
        entry.wrapper.style.opacity = shouldShow ? '1' : '0';
      }
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.renderer.setSize(width, height);
    this.css3dRenderer?.setSize(width, height);
    this.cameraController.resize(width, height);
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.isPointerDown = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    // En pantallas táctiles omitir hover-raycast para mantener 60 FPS fluidos al arrastrar
    if (e.pointerType === 'touch') return;
    if (this.isPointerDown) {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist > 6 && this.currentHoveredSeat) {
        this.clearHover();
      }
      return;
    }

    // Throttle de raycasting (~22 Hz) para evitar sobrecarga de CPU en ratones de alta frecuencia
    const now = performance.now();
    if (now - this.lastRaycastMs < 45) return;
    this.lastRaycastMs = now;

    this.updatePointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraController.camera);
    const hitSeat = this.seatsManager.raycast(this.raycaster);

    if (!hitSeat) {
      if (this.currentHoveredSeat) {
        this.clearHover();
      }
      return;
    }

    this.renderer.domElement.style.cursor = hitSeat.occupied ? 'not-allowed' : 'pointer';
    this.seatsManager.setHoveredSeatId(hitSeat.id);

    const pos = this.seatsManager.projectTooltipPosition(
      hitSeat,
      this.cameraController.camera,
      this.viewportWidth,
      this.viewportHeight
    );

    this.currentHoveredSeat = hitSeat;
    const movedEnough =
      Math.abs(pos.x - this.lastHoverEmit.x) > 8 || Math.abs(pos.y - this.lastHoverEmit.y) > 8;
    if (this.lastHoverEmit.id !== hitSeat.id || movedEnough) {
      this.lastHoverEmit = { id: hitSeat.id, x: pos.x, y: pos.y };
      this.callbacks.onHoverChange({
        seat: hitSeat,
        screenX: pos.x,
        screenY: pos.y,
      });
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.isPointerDown = false;

    if (moved > 6) return;

    this.updatePointerNdc(e.clientX, e.clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraController.camera);
    const hitSeat = this.seatsManager.raycast(this.raycaster);

    if (hitSeat && !hitSeat.occupied) {
      this.clearHover();
      this.callbacks.onSeatClick(hitSeat);
    }
  };

  private readonly handlePointerLeave = (): void => {
    this.isPointerDown = false;
    if (this.currentHoveredSeat) {
      this.clearHover();
    }
  };

  private clearHover(): void {
    this.currentHoveredSeat = null;
    this.lastHoverEmit = { id: '', x: -999, y: -999 };
    this.seatsManager.setHoveredSeatId(null);
    this.renderer.domElement.style.cursor = 'auto';
    this.callbacks.onHoverChange(null);
  }

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  };

  private readonly handleContextRestored = (): void => {
    if (!this.isDisposed && this.animationFrameId === null) {
      this.startLoop();
    }
  };

  syncSeats(
    seats: SeatItem[],
    selectedSeatIds: string[],
    activeSeatId: string | null,
    cameraMode: CameraMode
  ): void {
    this.seatsManager.syncState(seats, selectedSeatIds, activeSeatId, cameraMode);
  }

  syncCamera(mode: CameraMode, activeSeat: SeatItem | null): void {
    this.cameraController.transitionTo(mode, activeSeat);
  }

  syncShowMode(enabled: boolean): void {
    const changed = this.isShowActive !== enabled;
    this.isShowActive = enabled;

    this.venueBuilder.setShowMode(enabled);
    this.stageController.setShowMode(enabled);
    this.fireworksManager.setShowMode(enabled);

    if (changed && CONCERT_CONFIG.stageYoutubeId) {
      if (enabled) {
        this.mountYoutubeIframes();
      } else {
        this.unmountYoutubeIframes();
      }
    }
  }

  syncMuted(muted: boolean): void {
    this.isMuted = muted;
    this.stageController.setMuted(muted);
    const audioScreen = this.youtubeScreens.find((s) => s.spec.hasAudio);
    if (!audioScreen?.iframe?.contentWindow) return;
    audioScreen.iframe.contentWindow.postMessage(
      JSON.stringify({
        event: 'command',
        func: muted ? 'mute' : 'unMute',
        args: [],
      }),
      '*'
    );
    if (!muted) {
      for (const entry of this.youtubeScreens) {
        entry.iframe?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      }
    }
  }

  loadCustomVideoFile(objectUrl: string): void {
    this.unmountYoutubeIframes();
    this.stageController.setLocalVideoSource(objectUrl, true);
  }

  launchFireworksSalvo(count = 5): void {
    this.fireworksManager.launchSalvo(count);
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = (nowMs: number) => {
      if (this.isDisposed) return;
      this.animationFrameId = requestAnimationFrame(tick);

      // Ajuste adaptativo suave de DPR si la GPU sostiene < 40 FPS por 40 frames seguidos
      const frameDeltaMs = nowMs - this.lastFrameMs;
      this.lastFrameMs = nowMs;
      const minDpr = this.isMobile ? 0.85 : 1.0;
      if (frameDeltaMs > 25 && frameDeltaMs < 200 && this.currentDpr > minDpr) {
        this.slowFramesCount += 1;
        if (this.slowFramesCount >= 40) {
          this.slowFramesCount = 0;
          this.currentDpr = Math.max(minDpr, Number((this.currentDpr - 0.25).toFixed(2)));
          this.renderer.setPixelRatio(this.currentDpr);
        }
      } else if (frameDeltaMs < 20 && this.slowFramesCount > 0) {
        this.slowFramesCount -= 1;
      }

      const elapsed = this.clock.getElapsedTime();
      this.cameraController.update();
      this.venueBuilder.update(elapsed);
      this.stageController.update(elapsed, this.cameraController.camera);
      this.seatsManager.update(elapsed);
      this.fireworksManager.update(elapsed);

      if (this.isShowActive && this.css3dRenderer && CONCERT_CONFIG.stageYoutubeId) {
        this.updateYoutubeScreenVisibility();
        this.css3dRenderer.render(this.cssScene, this.cameraController.camera);
      }
      this.renderer.render(this.scene, this.cameraController.camera);
    };
    this.animationFrameId = requestAnimationFrame(tick);
  }

  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    this.resizeObserver.disconnect();
    this.unmountYoutubeIframes();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.cameraController.dispose();
    this.stageController.dispose();
    this.venueBuilder.dispose();
    this.seatsManager.dispose();
    this.fireworksManager.dispose();
    this.renderer.dispose();

    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
    if (this.css3dRenderer && this.css3dRenderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.css3dRenderer.domElement);
    }
  }
}
