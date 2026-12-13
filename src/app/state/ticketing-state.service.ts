import { computed, Injectable, inject, signal } from '@angular/core';
import { CONCERT_CONFIG } from '../config/concert.config';
import { generateInitialSeats } from '../data/seating.data';
import {
  CameraMode,
  HoveredTooltipState,
  SeatItem,
} from '../models/concert.models';
import { TicketingApiService } from '../services/ticketing-api.service';

export const SERVICE_FEE_RATE = 0.05;
export const TAX_RATE = 0.13;

@Injectable({ providedIn: 'root' })
export class TicketingStateService {
  private readonly api = inject(TicketingApiService);
  private readonly baseSeatsTemplate: SeatItem[] = generateInitialSeats().map((seat) =>
    CONCERT_CONFIG.enableTicketing ? seat : { ...seat, occupied: false }
  );

  readonly seats = signal<SeatItem[]>(this.baseSeatsTemplate);
  readonly selectedSeatIds = signal<string[]>([]);
  readonly activeSeatId = signal<string | null>(null);
  readonly cameraMode = signal<CameraMode>('overview');
  readonly isShowMode = signal<boolean>(false);
  readonly isMuted = signal<boolean>(false);
  readonly isHudHidden = signal<boolean>(false);
  readonly fireworksTrigger = signal<number>(0);
  readonly uploadedVideo = signal<{ url: string; name: string } | null>(null);
  readonly isCheckoutOpen = signal<boolean>(false);
  readonly isAdminOpen = signal<boolean>(false);
  readonly isTransitioning = signal<boolean>(false);
  readonly hoveredTooltip = signal<HoveredTooltipState | null>(null);
  readonly paidOrdersCount = signal<number>(0);
  readonly backendOnline = signal<boolean>(false);

  readonly selectedSeats = computed<SeatItem[]>(() => {
    const all = this.seats();
    const ids = this.selectedSeatIds();
    return ids
      .map((id) => all.find((s) => s.id === id))
      .filter((s): s is SeatItem => s !== undefined && !s.occupied);
  });

  readonly activeSeat = computed<SeatItem | null>(() => {
    const id = this.activeSeatId();
    if (!id) return null;
    return this.seats().find((s) => s.id === id && !s.occupied) ?? null;
  });

  readonly subtotalPrice = computed<number>(() =>
    this.selectedSeats().reduce((sum, seat) => sum + seat.price, 0)
  );

  readonly serviceFee = computed<number>(() =>
    Number((this.subtotalPrice() * SERVICE_FEE_RATE).toFixed(2))
  );

  readonly taxAmount = computed<number>(() =>
    Number(((this.subtotalPrice() + this.serviceFee()) * TAX_RATE).toFixed(2))
  );

  readonly totalPrice = computed<number>(() =>
    Number((this.subtotalPrice() + this.serviceFee() + this.taxAmount()).toFixed(2))
  );

  constructor() {
    if (CONCERT_CONFIG.enableTicketing) {
      void this.syncSeatsFromServer();
    }
  }

  async syncSeatsFromServer(): Promise<void> {
    try {
      const status = await this.api.getSeatStatus();
      this.backendOnline.set(true);
      this.paidOrdersCount.set(status.ordersCount);
      this.applyServerSeatOverrides(status.soldSeatIds, status.releasedSeatIds);
    } catch {
      this.backendOnline.set(false);
    }
  }

  applyServerSeatOverrides(soldSeatIds: string[], releasedSeatIds: string[]): void {
    const soldSet = new Set(soldSeatIds);
    const releasedSet = new Set(releasedSeatIds);

    this.seats.set(
      this.baseSeatsTemplate.map((base) => {
        if (soldSet.has(base.id)) return { ...base, occupied: true };
        if (releasedSet.has(base.id)) return { ...base, occupied: false };
        return { ...base };
      })
    );

    // Quitar de la selección cualquier asiento que haya pasado a ocupado
    this.selectedSeatIds.update((prev) => prev.filter((id) => !soldSet.has(id)));
    const active = this.activeSeatId();
    if (active && soldSet.has(active)) {
      this.activeSeatId.set(null);
      this.cameraMode.set('overview');
    }
  }

  selectAndFocusSeat(seat: SeatItem): void {
    if (seat.occupied) return;
    if (CONCERT_CONFIG.enableTicketing) {
      this.selectedSeatIds.update((prev) =>
        prev.includes(seat.id) ? prev : [...prev, seat.id]
      );
    } else {
      // En modo Experiencia, iluminar solo el punto de vista activo sin acumular carrito
      this.selectedSeatIds.set([seat.id]);
    }
    this.activeSeatId.set(seat.id);
    this.cameraMode.set('seat');
    this.hoveredTooltip.set(null);
  }

  focusSeat(seat: SeatItem): void {
    if (seat.occupied) return;
    this.activeSeatId.set(seat.id);
    this.cameraMode.set('seat');
    this.hoveredTooltip.set(null);
  }

  removeSeat(seatId: string): void {
    const next = this.selectedSeatIds().filter((id) => id !== seatId);
    this.selectedSeatIds.set(next);

    if (this.activeSeatId() === seatId) {
      const fallbackId = next[next.length - 1] ?? null;
      this.activeSeatId.set(fallbackId);
      if (!fallbackId) {
        this.cameraMode.set('overview');
      }
    }
  }

  toggleCameraMode(): void {
    if (!this.activeSeat()) return;
    this.cameraMode.update((mode) => (mode === 'seat' ? 'overview' : 'seat'));
  }

  exitToOverview(): void {
    this.cameraMode.set('overview');
    this.hoveredTooltip.set(null);
  }

  focusStageView(): void {
    this.cameraMode.set('stage');
    this.hoveredTooltip.set(null);
  }

  /**
   * Vuela instantáneamente a una ubicación destacada de cada zona para navegación fluida con 1 clic.
   */
  jumpToZonePreset(zoneId: 'campoVip' | 'preferencial' | 'general'): void {
    const preferredIds: Record<'campoVip' | 'preferencial' | 'general', string> = {
      campoVip: 'M-001',
      preferencial: 'TA14-12',
      general: 'GC14-12',
    };
    const all = this.seats();
    const target =
      all.find((s) => s.id === preferredIds[zoneId] && !s.occupied) ??
      all.find((s) => s.zoneId === zoneId && !s.occupied);

    if (target) {
      this.selectAndFocusSeat(target);
    }
  }

  toggleShowMode(): void {
    this.isShowMode.update((v) => !v);
  }

  toggleMute(): void {
    this.isMuted.update((v) => !v);
  }

  toggleHudHidden(): void {
    this.isHudHidden.update((v) => !v);
    this.hoveredTooltip.set(null);
  }

  showHud(): void {
    this.isHudHidden.set(false);
  }

  triggerFireworksSalvo(): void {
    this.fireworksTrigger.update((n) => n + 1);
  }

  setUploadedVideo(file: File): void {
    const url = URL.createObjectURL(file);
    this.uploadedVideo.set({ url, name: file.name });
  }

  openCheckout(): void {
    if (this.selectedSeats().length === 0) return;
    this.hoveredTooltip.set(null);
    this.isCheckoutOpen.set(true);
  }

  closeCheckout(): void {
    this.isCheckoutOpen.set(false);
  }

  openAdmin(): void {
    this.hoveredTooltip.set(null);
    this.isAdminOpen.set(true);
  }

  closeAdmin(): void {
    this.isAdminOpen.set(false);
  }

  completeBooking(purchasedSeatIds: string[]): void {
    const purchasedSet = new Set(purchasedSeatIds);
    this.seats.update((all) =>
      all.map((seat) =>
        purchasedSet.has(seat.id) ? { ...seat, occupied: true } : seat
      )
    );
    this.selectedSeatIds.set([]);
    this.activeSeatId.set(null);
    this.cameraMode.set('overview');
    this.isCheckoutOpen.set(false);
    this.hoveredTooltip.set(null);
    void this.syncSeatsFromServer();
  }
}
