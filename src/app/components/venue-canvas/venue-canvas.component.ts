import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { CONCERT_CONFIG, formatShortPrice } from '../../config/concert.config';
import { TicketingStateService } from '../../state/ticketing-state.service';
import { VenueEngine } from '../../three/venue-engine';

@Component({
  selector: 'app-venue-canvas',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #canvasHost class="relative h-full w-full overflow-hidden"></div>

    @if (!state.isHudHidden() && state.hoveredTooltip(); as tip) {
      <div
        class="pointer-events-none fixed z-30 min-w-[205px] -translate-x-1/2 -translate-y-full rounded-xl border border-amber-400/40 bg-[#0b0c12]/96 px-3.5 py-2.5 text-left shadow-[0_14px_45px_rgba(0,0,0,0.82)] sm:bg-[#0b0c12]/92 sm:backdrop-blur-md"
        [style.left.px]="tip.screenX"
        [style.top.px]="tip.screenY - 12"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-300/95">
            {{ tip.seat.zoneName }}
          </span>
          @if (config.enableTicketing) {
            @if (tip.seat.occupied) {
              <span class="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                Ocupado
              </span>
            } @else if (isSelected(tip.seat.id)) {
              <span class="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                Seleccionado
              </span>
            } @else {
              <span class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                Disponible
              </span>
            }
          } @else {
            <span class="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
              Vista 360°
            </span>
          }
        </div>

        <div class="mt-1 flex items-baseline justify-between gap-3">
          <span class="text-sm font-semibold text-white">
            @if (tip.seat.type === 'standing') {
              Mesa {{ tip.seat.id }}
            } @else {
              Fila {{ tip.seat.row }} · Asiento {{ tip.seat.seatCode }}
            }
          </span>
          @if (config.enableTicketing) {
            <span class="font-mono-code text-sm font-semibold text-amber-300">
              {{ formatShortPrice(tip.seat.price) }}
            </span>
          }
        </div>

        <p class="mt-0.5 text-[10px] text-zinc-400">{{ tip.seat.section }}</p>

        @if (!tip.seat.occupied) {
          <p class="mt-1 text-[10px] text-amber-200/80">
            {{
              tip.seat.type === 'standing'
                ? 'Clic para vivir la vista desde esta Mesa VIP'
                : 'Clic para probar la vista en 1ª persona al escenario'
            }}
          </p>
        }
      </div>
    }
  `,
})
export class VenueCanvasComponent implements AfterViewInit, OnDestroy {
  readonly state = inject(TicketingStateService);
  private readonly ngZone = inject(NgZone);
  private readonly canvasHost = viewChild.required<ElementRef<HTMLDivElement>>('canvasHost');

  private engine: VenueEngine | null = null;
  readonly config = CONCERT_CONFIG;
  readonly formatShortPrice = formatShortPrice;

  constructor() {
    effect(() => {
      const seats = this.state.seats();
      const selectedIds = this.state.selectedSeatIds();
      const activeId = this.state.activeSeatId();
      const mode = this.state.cameraMode();
      if (!this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.syncSeats(seats, selectedIds, activeId, mode);
      });
    });

    effect(() => {
      const mode = this.state.cameraMode();
      const activeSeat = this.state.activeSeat();
      if (!this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.syncCamera(mode, activeSeat);
      });
    });

    effect(() => {
      const showMode = this.state.isShowMode();
      if (!this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.syncShowMode(showMode);
      });
    });

    effect(() => {
      const muted = this.state.isMuted();
      if (!this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.syncMuted(muted);
      });
    });

    effect(() => {
      const trigger = this.state.fireworksTrigger();
      if (trigger === 0 || !this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.launchFireworksSalvo(5);
      });
    });

    effect(() => {
      const uploaded = this.state.uploadedVideo();
      if (!uploaded || !this.engine) return;
      this.ngZone.runOutsideAngular(() => {
        this.engine?.loadCustomVideoFile(uploaded.url);
      });
    });
  }

  isSelected(seatId: string): boolean {
    return this.state.selectedSeatIds().includes(seatId);
  }

  ngAfterViewInit(): void {
    const container = this.canvasHost().nativeElement;

    this.ngZone.runOutsideAngular(() => {
      this.engine = new VenueEngine(container, this.state.seats(), {
        onSeatClick: (seat) => {
          this.ngZone.run(() => this.state.selectAndFocusSeat(seat));
        },
        onHoverChange: (tooltip) => {
          this.ngZone.run(() => this.state.hoveredTooltip.set(tooltip));
        },
        onTransitioningChange: (transitioning) => {
          this.ngZone.run(() => this.state.isTransitioning.set(transitioning));
        },
      });

      this.engine.syncSeats(
        this.state.seats(),
        this.state.selectedSeatIds(),
        this.state.activeSeatId(),
        this.state.cameraMode()
      );
      this.engine.syncShowMode(this.state.isShowMode());
    });
  }

  ngOnDestroy(): void {
    this.ngZone.runOutsideAngular(() => {
      this.engine?.dispose();
      this.engine = null;
    });
  }
}
