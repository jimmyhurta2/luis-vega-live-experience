import * as THREE from 'three';
import { CHAIRS_PER_VIP_TABLE } from '../data/seating.data';
import { CameraMode, SeatItem } from '../models/concert.models';

const COLOR_OCCUPIED = new THREE.Color('#222530');
const COLOR_SELECTED = new THREE.Color('#f5b041');
const COLOR_HOVER = new THREE.Color('#fbbf24');
const COLOR_TRIM_DEFAULT = new THREE.Color('#473539');
const COLOR_TRIM_OCCUPIED = new THREE.Color('#181a22');
const COLOR_TRIM_SELECTED = new THREE.Color('#ffe082');

const TABLE_CLOTH_AVAILABLE = new THREE.Color('#eaeef5');
const TABLE_CLOTH_OCCUPIED = new THREE.Color('#2c303d');
const TABLE_CLOTH_SELECTED = new THREE.Color('#fde68a');
const TABLE_CLOTH_HOVER = new THREE.Color('#fef3c7');

const CHAIR_AVAILABLE = new THREE.Color('#d8e0ec');
const CHAIR_OCCUPIED = new THREE.Color('#262a36');
const CHAIR_SELECTED = new THREE.Color('#f5b041');
const CHAIR_HOVER = new THREE.Color('#fcd34d');

/**
 * Renderizador instanciado ultra-optimizado (60 FPS):
 * - 300 Mesas VIP de Gala con mantel blanco/champán, centro de mesa luminoso cálido
 *   y EXACTAMENTE 12 sillas alrededor de cada mesa (= 3.600 sillas en 2 draw calls!)
 * - 1.344 butacas premium distribuidas en las 28 filas de ambas graderías curvas
 */
export class SeatsManager {
  readonly group = new THREE.Group();

  private seats: SeatItem[] = [];
  private vipTables: SeatItem[] = [];
  private grandstandSeats: SeatItem[] = [];
  private selectedIds = new Set<string>();
  private activeSeatId: string | null = null;
  private hoveredSeatId: string | null = null;
  private cameraMode: CameraMode = 'overview';

  // InstancedMeshes para butacas de las 28 filas en ambas graderías
  private readonly cushionMesh: THREE.InstancedMesh;
  private readonly backrestMesh: THREE.InstancedMesh;
  private readonly trimMesh: THREE.InstancedMesh;

  // InstancedMeshes para las 300 Mesas VIP (12 sillas c/u = 3.600 sillas)
  private readonly tablePadMesh: THREE.InstancedMesh;
  private readonly tableTopMesh: THREE.InstancedMesh;
  private readonly tableLampMesh: THREE.InstancedMesh;
  private readonly tableChairSeatMesh: THREE.InstancedMesh;
  private readonly tableChairBackMesh: THREE.InstancedMesh;

  private readonly selectionHaloGroup = new THREE.Group();
  private readonly isMobile: boolean;
  private seatLookup = new Map<string, { type: 'table' | 'seat'; index: number; item: SeatItem }>();
  private readonly tempColorD = new THREE.Color();

  private readonly tableHaloGeo = new THREE.RingGeometry(1.18, 1.36, 36);
  private readonly tableColumnGeo = new THREE.CylinderGeometry(0.7, 1.25, 2.8, 24, 1, true);
  private readonly seatHaloRingGeo = new THREE.RingGeometry(0.32, 0.42, 24);
  private readonly seatCrownGeo = new THREE.BoxGeometry(0.46, 0.04, 0.05);

  private readonly activeHaloMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.92,
    toneMapped: false,
  });
  private readonly passiveHaloMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.55,
    toneMapped: false,
  });
  private readonly lightColumnMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly crownEmissiveMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 2.8,
    toneMapped: false,
  });

  private readonly interactiveMeshes: THREE.Object3D[] = [];
  private readonly tempColorA = new THREE.Color();
  private readonly tempColorB = new THREE.Color();
  private readonly tempColorC = new THREE.Color();
  private readonly projVector = new THREE.Vector3();

  constructor(initialSeats: SeatItem[], isMobile = false) {
    this.isMobile = isMobile;
    this.seats = initialSeats;
    this.vipTables = initialSeats.filter((s) => s.type === 'standing');
    this.grandstandSeats = initialSeats.filter((s) => s.type === 'seated');

    const geos = this.createGeometries(isMobile);
    const totalTableChairs = this.vipTables.length * CHAIRS_PER_VIP_TABLE;

    // En móvil usamos MeshLambertMaterial (4x más ligero que PBR en shaders móviles)
    const makeDiffuseMat = (roughness: number, metalness: number) =>
      isMobile
        ? new THREE.MeshLambertMaterial()
        : new THREE.MeshStandardMaterial({ roughness, metalness });

    // 1. Butacas de las 28 filas en ambas graderías curvas
    this.cushionMesh = new THREE.InstancedMesh(
      geos.cushionGeo,
      makeDiffuseMat(0.78, 0.1),
      this.grandstandSeats.length
    );
    this.cushionMesh.receiveShadow = !isMobile;

    this.backrestMesh = new THREE.InstancedMesh(
      geos.backrestGeo,
      makeDiffuseMat(0.74, 0.12),
      this.grandstandSeats.length
    );
    this.backrestMesh.receiveShadow = !isMobile;

    this.trimMesh = new THREE.InstancedMesh(
      geos.trimGeo,
      makeDiffuseMat(0.25, 0.85),
      this.grandstandSeats.length
    );

    // 2. 300 Mesas VIP de Gala
    this.tablePadMesh = new THREE.InstancedMesh(
      geos.tablePadGeo,
      makeDiffuseMat(0.5, 0.28),
      this.vipTables.length
    );
    this.tablePadMesh.receiveShadow = !isMobile;

    this.tableTopMesh = new THREE.InstancedMesh(
      geos.tableTopGeo,
      makeDiffuseMat(0.42, 0.12),
      this.vipTables.length
    );
    this.tableTopMesh.castShadow = !isMobile;
    this.tableTopMesh.receiveShadow = !isMobile;

    this.tableLampMesh = new THREE.InstancedMesh(
      geos.tableLampGeo,
      isMobile
        ? new THREE.MeshBasicMaterial({ toneMapped: false })
        : new THREE.MeshStandardMaterial({
            roughness: 0.2,
            metalness: 0.3,
            emissive: '#ffffff',
            emissiveIntensity: 1.35,
            toneMapped: false,
          }),
      this.vipTables.length
    );

    // 3.600 Sillas de gala (12 sillas alrededor de cada mesa)
    const chairMat = makeDiffuseMat(0.48, 0.18);
    this.tableChairSeatMesh = new THREE.InstancedMesh(
      geos.chairSeatGeo,
      chairMat,
      totalTableChairs
    );
    this.tableChairBackMesh = new THREE.InstancedMesh(
      geos.chairBackGeo,
      chairMat,
      totalTableChairs
    );

    this.group.add(
      this.tablePadMesh,
      this.tableTopMesh,
      this.tableLampMesh,
      this.tableChairSeatMesh,
      this.tableChairBackMesh,
      this.cushionMesh,
      this.backrestMesh,
      this.trimMesh,
      this.selectionHaloGroup
    );

    // Raycasting ligero: solo 2 mallas instanciadas principales (base mesa + respaldo butaca)
    this.interactiveMeshes.push(this.tablePadMesh, this.backrestMesh);

    this.rebuildLookup();
    this.applyStaticMatrices();
    this.refreshColors();
  }

  private rebuildLookup(): void {
    this.seatLookup.clear();
    this.vipTables.forEach((item, index) => {
      this.seatLookup.set(item.id, { type: 'table', index, item });
    });
    this.grandstandSeats.forEach((item, index) => {
      this.seatLookup.set(item.id, { type: 'seat', index, item });
    });
  }

  private createGeometries(isMobile: boolean) {
    // Butacas de gradería (compactas para que 28 filas se lean nítidas y fluidas a 60 FPS)
    const cushionGeo = new THREE.BoxGeometry(0.54, 0.14, 0.44);
    cushionGeo.translate(0, 0.36, 0.02);

    const backrestGeo = new THREE.BoxGeometry(0.54, 0.56, 0.1);
    backrestGeo.rotateX(-0.14);
    backrestGeo.translate(0, 0.66, 0.22);

    const trimGeo = new THREE.BoxGeometry(0.52, 0.036, 0.05);
    trimGeo.translate(0, 0.96, 0.27);

    // Mesa VIP de Gala (menos segmentos radiales en móvil para ahorrar ~35k vértices)
    const padSegs = isMobile ? 12 : 24;
    const topSegs = isMobile ? 12 : 24;
    const lampSegs = isMobile ? 8 : 14;

    const tablePadGeo = new THREE.CylinderGeometry(1.24, 1.28, 0.05, padSegs);
    tablePadGeo.translate(0, 0.025, 0);

    const tableTopGeo = new THREE.CylinderGeometry(0.74, 0.68, 0.74, topSegs);
    tableTopGeo.translate(0, 0.4, 0);

    const tableLampGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.22, lampSegs);
    tableLampGeo.translate(0, 0.88, 0);

    // Silla de banquete (12 alrededor de cada mesa, radio 1.04m)
    const chairSeatGeo = new THREE.BoxGeometry(0.32, 0.1, 0.32);
    chairSeatGeo.translate(0, 0.42, 0);

    const chairBackGeo = new THREE.BoxGeometry(0.32, 0.46, 0.06);
    chairBackGeo.translate(0, 0.68, 0.14);

    return {
      cushionGeo,
      backrestGeo,
      trimGeo,
      tablePadGeo,
      tableTopGeo,
      tableLampGeo,
      chairSeatGeo,
      chairBackGeo,
    };
  }

  private applyStaticMatrices(): void {
    const dummy = new THREE.Object3D();

    // 1. Posicionar 1.344 butacas en las 28 filas de ambas graderías
    const seatedMeshes = [this.cushionMesh, this.backrestMesh, this.trimMesh];
    this.grandstandSeats.forEach((seat, i) => {
      dummy.position.set(...seat.position);
      dummy.rotation.set(0, seat.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      for (const m of seatedMeshes) m.setMatrixAt(i, dummy.matrix);
    });
    for (const m of seatedMeshes) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    }

    // 2. Posicionar 300 Mesas VIP + 12 sillas radiales alrededor de cada mesa (= 3.600 sillas)
    const chairOrbitRadius = 1.04;
    const chairDummy = new THREE.Object3D();

    this.vipTables.forEach((table, tableIdx) => {
      const [tx, ty, tz] = table.position;
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(0, table.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      this.tablePadMesh.setMatrixAt(tableIdx, dummy.matrix);
      this.tableTopMesh.setMatrixAt(tableIdx, dummy.matrix);
      this.tableLampMesh.setMatrixAt(tableIdx, dummy.matrix);

      // 12 sillas espaciadas exactamente cada 30° mirando hacia el centro de la mesa
      for (let c = 0; c < CHAIRS_PER_VIP_TABLE; c++) {
        const angle = (c / CHAIRS_PER_VIP_TABLE) * Math.PI * 2;
        const cx = tx + Math.sin(angle) * chairOrbitRadius;
        const cz = tz + Math.cos(angle) * chairOrbitRadius;
        chairDummy.position.set(cx, ty, cz);
        // El respaldo de la silla está en +Z local, así que rotY = angle lo coloca hacia afuera
        chairDummy.rotation.set(0, angle, 0);
        chairDummy.scale.set(1, 1, 1);
        chairDummy.updateMatrix();

        const globalChairIdx = tableIdx * CHAIRS_PER_VIP_TABLE + c;
        this.tableChairSeatMesh.setMatrixAt(globalChairIdx, chairDummy.matrix);
        this.tableChairBackMesh.setMatrixAt(globalChairIdx, chairDummy.matrix);
      }
    });

    for (const m of [
      this.tablePadMesh,
      this.tableTopMesh,
      this.tableLampMesh,
      this.tableChairSeatMesh,
      this.tableChairBackMesh,
    ]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    }
  }

  syncState(
    seats: SeatItem[],
    selectedSeatIds: string[],
    activeSeatId: string | null,
    cameraMode: CameraMode
  ): void {
    this.seats = seats;
    this.vipTables = seats.filter((s) => s.type === 'standing');
    this.grandstandSeats = seats.filter((s) => s.type === 'seated');
    this.selectedIds = new Set(selectedSeatIds);
    this.activeSeatId = activeSeatId;
    this.cameraMode = cameraMode;

    this.rebuildLookup();
    this.refreshColors();
    this.rebuildSelectionHalos();
  }

  setHoveredSeatId(seatId: string | null): void {
    if (this.hoveredSeatId === seatId) return;
    const prevId = this.hoveredSeatId;
    this.hoveredSeatId = seatId;

    // Actualización quirúrgica O(1): solo repinta el asiento anterior y el nuevo (evita recorrer 5.244 instancias)
    let touchedSeats = false;
    let touchedTables = false;
    for (const id of [prevId, seatId]) {
      if (!id) continue;
      const entry = this.seatLookup.get(id);
      if (!entry) continue;
      if (entry.type === 'seat') {
        this.applyGrandstandSeatColor(entry.item, entry.index);
        touchedSeats = true;
      } else {
        this.applyVipTableColor(entry.item, entry.index);
        touchedTables = true;
      }
    }

    if (touchedSeats) {
      if (this.cushionMesh.instanceColor) this.cushionMesh.instanceColor.needsUpdate = true;
      if (this.backrestMesh.instanceColor) this.backrestMesh.instanceColor.needsUpdate = true;
      if (this.trimMesh.instanceColor) this.trimMesh.instanceColor.needsUpdate = true;
    }
    if (touchedTables) {
      if (this.tablePadMesh.instanceColor) this.tablePadMesh.instanceColor.needsUpdate = true;
      if (this.tableTopMesh.instanceColor) this.tableTopMesh.instanceColor.needsUpdate = true;
      if (this.tableLampMesh.instanceColor) this.tableLampMesh.instanceColor.needsUpdate = true;
      if (this.tableChairSeatMesh.instanceColor) this.tableChairSeatMesh.instanceColor.needsUpdate = true;
      if (this.tableChairBackMesh.instanceColor) this.tableChairBackMesh.instanceColor.needsUpdate = true;
    }
  }

  private applyGrandstandSeatColor(seat: SeatItem, i: number): void {
    const cMain = this.tempColorA;
    const cTrim = this.tempColorB;
    const isSelected = this.selectedIds.has(seat.id);
    const isHovered = this.hoveredSeatId === seat.id;

    if (seat.occupied) {
      cMain.copy(COLOR_OCCUPIED);
      cTrim.copy(COLOR_TRIM_OCCUPIED);
    } else if (isSelected) {
      cMain.copy(COLOR_SELECTED);
      if (isHovered) cMain.offsetHSL(0, 0.04, 0.08);
      cTrim.copy(COLOR_TRIM_SELECTED);
    } else if (isHovered) {
      cMain.set(seat.baseColor).lerp(COLOR_HOVER, 0.65);
      cTrim.copy(COLOR_TRIM_SELECTED);
    } else {
      cMain.set(seat.baseColor);
      cTrim.copy(COLOR_TRIM_DEFAULT);
    }

    this.cushionMesh.setColorAt(i, cMain);
    this.backrestMesh.setColorAt(i, cMain);
    this.trimMesh.setColorAt(i, cTrim);
  }

  private applyVipTableColor(table: SeatItem, tableIdx: number): void {
    const cMain = this.tempColorA;
    const cTrim = this.tempColorB;
    const cLamp = this.tempColorC;
    const chairColor = this.tempColorD;
    const isSelected = this.selectedIds.has(table.id);
    const isHovered = this.hoveredSeatId === table.id;

    if (table.occupied) {
      cMain.set('#181a24');
      cTrim.copy(TABLE_CLOTH_OCCUPIED);
      cLamp.set('#333847');
      chairColor.copy(CHAIR_OCCUPIED);
    } else if (isSelected) {
      cMain.set('#b45309');
      cTrim.copy(TABLE_CLOTH_SELECTED);
      cLamp.set('#fef08a');
      chairColor.copy(CHAIR_SELECTED);
    } else if (isHovered) {
      cMain.set('#92400e');
      cTrim.copy(TABLE_CLOTH_HOVER);
      cLamp.set('#fde047');
      chairColor.copy(CHAIR_HOVER);
    } else {
      // Estética de gala nocturna: base burdeos oscuro, mantel marfil luminoso y lámpara cálida dorada
      cMain.set('#3a1324');
      cTrim.copy(TABLE_CLOTH_AVAILABLE);
      cLamp.set('#f59e0b');
      chairColor.copy(CHAIR_AVAILABLE);
    }

    this.tablePadMesh.setColorAt(tableIdx, cMain);
    this.tableTopMesh.setColorAt(tableIdx, cTrim);
    this.tableLampMesh.setColorAt(tableIdx, cLamp);

    const baseChairIdx = tableIdx * CHAIRS_PER_VIP_TABLE;
    for (let c = 0; c < CHAIRS_PER_VIP_TABLE; c++) {
      this.tableChairSeatMesh.setColorAt(baseChairIdx + c, chairColor);
      this.tableChairBackMesh.setColorAt(baseChairIdx + c, chairColor);
    }
  }

  private refreshColors(): void {
    for (let i = 0; i < this.grandstandSeats.length; i++) {
      this.applyGrandstandSeatColor(this.grandstandSeats[i], i);
    }
    if (this.cushionMesh.instanceColor) this.cushionMesh.instanceColor.needsUpdate = true;
    if (this.backrestMesh.instanceColor) this.backrestMesh.instanceColor.needsUpdate = true;
    if (this.trimMesh.instanceColor) this.trimMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.vipTables.length; i++) {
      this.applyVipTableColor(this.vipTables[i], i);
    }
    for (const m of [
      this.tablePadMesh,
      this.tableTopMesh,
      this.tableLampMesh,
      this.tableChairSeatMesh,
      this.tableChairBackMesh,
    ]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  private rebuildSelectionHalos(): void {
    while (this.selectionHaloGroup.children.length > 0) {
      this.selectionHaloGroup.remove(this.selectionHaloGroup.children[0]);
    }

    let activeSeat: SeatItem | null = null;

    for (const seat of this.seats) {
      if (!this.selectedIds.has(seat.id) || seat.occupied) continue;
      const isActive = seat.id === this.activeSeatId;
      if (isActive) activeSeat = seat;
      const isCurrentPov = this.cameraMode === 'seat' && isActive;
      const haloMat = isActive ? this.activeHaloMat : this.passiveHaloMat;

      if (seat.type === 'standing') {
        const g = new THREE.Group();
        g.position.set(seat.position[0], seat.position[1] + 0.05, seat.position[2]);

        const ring = new THREE.Mesh(this.tableHaloGeo, haloMat);
        ring.rotation.x = -Math.PI / 2;
        g.add(ring);

        if (!isCurrentPov) {
          const col = new THREE.Mesh(this.tableColumnGeo, this.lightColumnMat);
          col.position.y = 1.4;
          g.add(col);
        }
        this.selectionHaloGroup.add(g);
      } else {
        const g = new THREE.Group();
        g.position.set(seat.position[0], seat.position[1] + 0.02, seat.position[2]);
        g.rotation.y = seat.rotY;

        const ring = new THREE.Mesh(this.seatHaloRingGeo, haloMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(0, 0.02, 0.04);
        g.add(ring);

        const crown = new THREE.Mesh(this.seatCrownGeo, this.crownEmissiveMat);
        crown.position.set(0, 0.98, 0.28);
        g.add(crown);

        this.selectionHaloGroup.add(g);
      }
    }
  }

  raycast(raycaster: THREE.Raycaster): SeatItem | null {
    const hits = raycaster.intersectObjects(this.interactiveMeshes, false);
    if (hits.length === 0) return null;

    const hit = hits[0];
    if (typeof hit.instanceId !== 'number') return null;

    const isTable = hit.object === this.tablePadMesh;

    const item = isTable
      ? this.vipTables[hit.instanceId]
      : this.grandstandSeats[hit.instanceId];

    if (!item) return null;
    if (this.cameraMode === 'seat' && item.id === this.activeSeatId) {
      return null;
    }
    return item;
  }

  projectTooltipPosition(
    seat: SeatItem,
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number
  ): { x: number; y: number } {
    const yOffset = seat.type === 'standing' ? 1.25 : 1.35;
    this.projVector.set(seat.position[0], seat.position[1] + yOffset, seat.position[2]);
    this.projVector.project(camera);
    return {
      x: (this.projVector.x * 0.5 + 0.5) * viewportWidth,
      y: (-this.projVector.y * 0.5 + 0.5) * viewportHeight,
    };
  }

  update(elapsedTime: number): void {
    if (this.activeSeatId) {
      this.activeHaloMat.opacity = 0.78 + Math.sin(elapsedTime * 3.0) * 0.16;
    }
  }

  dispose(): void {
    this.tableHaloGeo.dispose();
    this.tableColumnGeo.dispose();
    this.seatHaloRingGeo.dispose();
    this.seatCrownGeo.dispose();
    this.activeHaloMat.dispose();
    this.passiveHaloMat.dispose();
    this.lightColumnMat.dispose();
    this.crownEmissiveMat.dispose();

    const meshes = [
      this.cushionMesh,
      this.backrestMesh,
      this.trimMesh,
      this.tablePadMesh,
      this.tableTopMesh,
      this.tableLampMesh,
      this.tableChairSeatMesh,
      this.tableChairBackMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
      else m.material.dispose();
    }
  }
}
