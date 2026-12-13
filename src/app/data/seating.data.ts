import { CONCERT_CONFIG } from '../config/concert.config';
import { SeatItem } from '../models/concert.models';

export const GRANDSTAND_ROW_COUNT = 28;
export const VIP_TABLE_COUNT = 300;
export const CHAIRS_PER_VIP_TABLE = 12;

export const VENUE_DIMENSIONS = {
  stageCenter: [0, 0, -3.0] as [number, number, number],
  stageHeight: 2.1,
  stageSize: 13.6,
  stageCenterTarget: [0, 6.4, -3.0] as [number, number, number],
  // Ángulo panorámico premium de lujo mostrando el estadio completo de 28 filas y las 300 mesas iluminadas
  overviewCameraPos: [-32.0, 56.0, 74.0] as [number, number, number],
  overviewTarget: [0, 2.5, -1.0] as [number, number, number],
  // Geometría compartida de los dos arcos curvos de 28 filas
  westArcCenterX: 30.0,
  eastArcCenterX: -30.0,
  arcCenterZ: 0.0,
  firstRowRadius: 69.8,
  rowRadialStep: 0.76,
  firstRowElevation: 1.45,
  rowVerticalStep: 0.36,
};

function createSeededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 1. EXACTAMENTE 300 MESAS VIP DE GALA (12 sillas cada mesa) dispuestas simétricamente
 *    alrededor del escenario 360° sobre la cancha ovalada, separadas por pasillos iluminados.
 */
function generate300VipTables(rand: () => number): Omit<SeatItem, 'index'>[] {
  const zone = CONCERT_CONFIG.zones.campoVip;
  const [scx, , scz] = VENUE_DIMENSIONS.stageCenter;

  // Generar 150 pares simétricos (= 300 mesas) estrictamente dentro del campo rectangular de fútbol (48m × 66m)
  const pitch = 2.84;
  const candidatePairs: Array<{ x: number; z: number; priority: number; area: string }> = [];

  for (let col = 0; col < 10; col++) {
    const x = 2.2 + col * pitch;
    if (x > 22.6) continue;
    for (let row = -12; row <= 13; row++) {
      const z = scz + row * pitch;
      if (z < -31.6 || z > 31.6) continue;

      // Dejar pasillo transversal libre frente a los flancos del escenario
      if (Math.abs(z - scz) < 2.1) continue;

      // Zona de exclusión alrededor del escenario 360°
      if (x < 9.0 && Math.abs(z - scz) < 9.0) continue;

      const distToStage = Math.hypot(x - scx, z - scz);
      const sectorBias = z > scz + 8 ? -4.5 : z < scz - 8 ? 3.5 : 0;
      const priority = distToStage + sectorBias;

      let area = 'Sector Flanco VIP';
      if (z > scz + 8.5) {
        area = distToStage < 18 ? 'Primera Línea Sur' : 'Campo VIP Sur';
      } else if (z < scz - 8.5) {
        area = 'Campo VIP Norte';
      } else {
        area = 'Flanco Escenario 360°';
      }

      candidatePairs.push({ x, z, priority, area });
    }
  }

  // Ordenar por cercanía y equilibrio estético y tomar exactamente 150 pares = 300 mesas simétricas
  candidatePairs.sort((a, b) => a.priority - b.priority);
  const selectedPairs = candidatePairs.slice(0, VIP_TABLE_COUNT / 2);

  // Expandir pares (+x, -x) ordenados de adelante hacia atrás para numeración M-001 .. M-300
  const allSpots: Array<{ x: number; z: number; area: string }> = [];
  for (const p of selectedPairs) {
    allSpots.push({ x: -p.x, z: p.z, area: p.area });
    allSpots.push({ x: p.x, z: p.z, area: p.area });
  }

  return allSpots.map((spot, idx) => {
    const num = idx + 1;
    const seatCode = String(num).padStart(3, '0');
    const id = `M-${seatCode}`;
    const isProtected = id === 'M-001' || id === 'M-002' || id === 'M-010' || id === 'M-015';
    const occupied = !isProtected && rand() < 0.2;
    const rotY = Math.atan2(spot.x - scx, spot.z - scz);

    return {
      id,
      type: 'standing',
      row: 'MESA',
      rowIndex: -1,
      number: num,
      seatCode,
      section: spot.area,
      zoneId: zone.id,
      zoneName: zone.name,
      zoneShortName: zone.shortName,
      price: zone.price,
      baseColor: zone.color,
      position: [spot.x, 0.02, spot.z],
      eyePosition: [spot.x, 1.72, spot.z],
      rotY,
      occupied,
    };
  });
}

/**
 * 2. TRIBUNA AZUL PREFERENCIAL — 28 FILAS CURVAS (Oeste / Izquierda).
 */
function generate28RowBlueWestSeats(rand: () => number): Omit<SeatItem, 'index'>[] {
  const zone = CONCERT_CONFIG.zones.preferencial;
  const [scx, , scz] = VENUE_DIMENSIONS.stageCenter;
  const {
    westArcCenterX,
    arcCenterZ,
    firstRowRadius,
    rowRadialStep,
    firstRowElevation,
    rowVerticalStep,
  } = VENUE_DIMENSIONS;

  const seats: Omit<SeatItem, 'index'>[] = [];
  // 3 sectores separados por 2 escaleras iluminadas (24 asientos representativos por fila × 28 filas = 672)
  const blocks = [
    { startDeg: 155.5, endDeg: 168.5, count: 7 },
    { startDeg: 171.2, endDeg: 188.8, count: 10 },
    { startDeg: 191.5, endDeg: 204.5, count: 7 },
  ];

  for (let r = 0; r < GRANDSTAND_ROW_COUNT; r++) {
    const rowNum = String(r + 1).padStart(2, '0');
    const radius = firstRowRadius + r * rowRadialStep;
    const elevation = firstRowElevation + r * rowVerticalStep;
    let seatNum = 1;

    for (const block of blocks) {
      for (let i = 0; i < block.count; i++) {
        const t = block.count === 1 ? 0.5 : i / (block.count - 1);
        const deg = block.startDeg + (block.endDeg - block.startDeg) * t;
        const rad = (deg * Math.PI) / 180;

        const x = westArcCenterX + Math.cos(rad) * radius;
        const z = arcCenterZ + Math.sin(rad) * radius;
        const rotY = Math.atan2(x - scx, z - scz);

        const seatCode = String(seatNum).padStart(2, '0');
        const id = `TA${rowNum}-${seatCode}`;
        const isProtected = id === 'TA05-12' || id === 'TA14-12' || id === 'TA22-12';
        const occupied = !isProtected && rand() < 0.24;
        const underRoof = r >= 12 && deg >= 169 && deg <= 191;

        seats.push({
          id,
          type: 'seated',
          row: rowNum,
          rowIndex: r,
          number: seatNum,
          seatCode,
          section: underRoof ? 'Tribuna Azul (Sector Techado)' : 'Tribuna Azul Curva',
          wingId: 'left',
          zoneId: zone.id,
          zoneName: zone.name,
          zoneShortName: zone.shortName,
          price: zone.price,
          baseColor: zone.color,
          position: [x, elevation, z],
          eyePosition: [x + 0.22, elevation + 1.18, z],
          rotY,
          occupied,
        });
        seatNum += 1;
      }
    }
  }

  return seats;
}

/**
 * 3. GRADERÍA CURVA GENERAL — 28 FILAS CURVAS (Este / Derecha).
 */
function generate28RowEastCurvedSeats(rand: () => number): Omit<SeatItem, 'index'>[] {
  const zone = CONCERT_CONFIG.zones.general;
  const [scx, , scz] = VENUE_DIMENSIONS.stageCenter;
  const {
    eastArcCenterX,
    arcCenterZ,
    firstRowRadius,
    rowRadialStep,
    firstRowElevation,
    rowVerticalStep,
  } = VENUE_DIMENSIONS;

  const seats: Omit<SeatItem, 'index'>[] = [];
  const blocks = [
    { startDeg: -24.5, endDeg: -11.5, count: 7 },
    { startDeg: -8.8, endDeg: 8.8, count: 10 },
    { startDeg: 11.5, endDeg: 24.5, count: 7 },
  ];

  for (let r = 0; r < GRANDSTAND_ROW_COUNT; r++) {
    const rowNum = String(r + 1).padStart(2, '0');
    const radius = firstRowRadius + r * rowRadialStep;
    const elevation = firstRowElevation + r * rowVerticalStep;
    let seatNum = 1;

    for (const block of blocks) {
      for (let i = 0; i < block.count; i++) {
        const t = block.count === 1 ? 0.5 : i / (block.count - 1);
        const deg = block.startDeg + (block.endDeg - block.startDeg) * t;
        const rad = (deg * Math.PI) / 180;

        const x = eastArcCenterX + Math.cos(rad) * radius;
        const z = arcCenterZ + Math.sin(rad) * radius;
        const rotY = Math.atan2(x - scx, z - scz);

        const seatCode = String(seatNum).padStart(2, '0');
        const id = `GC${rowNum}-${seatCode}`;
        const isProtected = id === 'GC06-12' || id === 'GC16-12';
        const occupied = !isProtected && rand() < 0.2;

        seats.push({
          id,
          type: 'seated',
          row: rowNum,
          rowIndex: r + GRANDSTAND_ROW_COUNT,
          number: seatNum,
          seatCode,
          section: 'Gradería Curva Este',
          wingId: 'right',
          zoneId: zone.id,
          zoneName: zone.name,
          zoneShortName: zone.shortName,
          price: zone.price,
          baseColor: zone.color,
          position: [x, elevation, z],
          eyePosition: [x - 0.22, elevation + 1.18, z],
          rotY,
          occupied,
        });
        seatNum += 1;
      }
    }
  }

  return seats;
}

export function generateInitialSeats(): SeatItem[] {
  const rand = createSeededRandom(20261018);
  const tables = generate300VipTables(rand);
  const blueStand = generate28RowBlueWestSeats(rand);
  const eastStand = generate28RowEastCurvedSeats(rand);

  return [...tables, ...blueStand, ...eastStand].map((item, index) => ({
    ...item,
    index,
  }));
}
