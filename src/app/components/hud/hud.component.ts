import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  CONCERT_CONFIG,
  formatPrice,
  formatShortPrice,
} from '../../config/concert.config';
import { TicketingStateService } from '../../state/ticketing-state.service';

@Component({
  selector: 'app-hud',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.isHudHidden()) {
      <!-- Vista 100% limpia: solo un botón discreto para restaurar los controles -->
      <button
        type="button"
        (click)="state.toggleHudHidden()"
        class="fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#090a10]/55 px-3.5 py-2 text-xs font-medium text-zinc-200/90 shadow-[0_8px_28px_rgba(0,0,0,0.6)] transition hover:border-amber-400/50 hover:bg-[#090a10]/90 hover:text-amber-200 active:scale-95"
        aria-label="Mostrar controles"
        title="Mostrar controles (Esc)"
      >
        <svg class="h-4 w-4 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>Mostrar controles</span>
      </button>
    } @else {
    <div class="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      <!-- === BARRA SUPERIOR === -->
      <header class="flex flex-wrap items-start justify-between gap-3">
        <!-- Izquierda: Identidad del concierto -->
        <div
          class="pointer-events-auto flex max-w-full items-center gap-3.5 rounded-2xl border border-white/10 bg-[#090a10]/94 px-4 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.55)] sm:bg-[#090a10]/78 sm:backdrop-blur-xl"
        >
          <div
            class="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-gradient-to-br from-amber-500/20 to-rose-900/20 text-amber-300 sm:flex"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"
              />
            </svg>
          </div>
          <div class="min-w-0">
            <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h1 class="font-display text-xl font-bold tracking-wide text-white sm:text-2xl">
                {{ config.artist }}
              </h1>
              <span class="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300/90 sm:text-xs">
                {{ config.tour }}
              </span>
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-zinc-400 sm:text-xs">
              <span class="inline-flex items-center gap-1.5">
                <svg class="h-3.5 w-3.5 text-amber-400/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <path d="M16 2v4M8 2v4M3 10h18" />
                </svg>
                {{ config.date }} · {{ config.time }}
              </span>
              <span class="inline-flex items-center gap-1.5">
                <svg class="h-3.5 w-3.5 text-amber-400/80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                {{ config.venue }}, {{ config.city }}
              </span>
            </div>
          </div>
        </div>

        <!-- Derecha: Leyenda de Zonas del Recinto (y controles de venta solo si enableTicketing está activo) -->
        <div class="pointer-events-auto flex flex-col items-end gap-2">
          <div class="flex items-center gap-2">
            <!-- Leyenda interactiva Desktop: clic en cualquier zona para volar directo -->
            <div
              class="hidden items-center gap-2 rounded-2xl border border-white/10 bg-[#090a10]/78 px-3 py-2 text-xs shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl lg:flex"
            >
              @for (zone of zonesList; track zone.id) {
                <button
                  type="button"
                  (click)="state.jumpToZonePreset(zone.id)"
                  class="flex items-center gap-1.5 rounded-xl px-2.5 py-1 transition hover:bg-white/10"
                  [class]="
                    state.cameraMode() === 'seat' && state.activeSeat()?.zoneId === zone.id
                      ? 'bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/40'
                      : 'text-zinc-200'
                  "
                >
                  <span
                    class="h-2.5 w-2.5 rounded-full ring-1 ring-white/25"
                    [style.background-color]="zone.dotColor"
                  ></span>
                  <span>{{ zone.name }}</span>
                </button>
              }
            </div>

            <!-- Botón leyenda en móvil/tablet -->
            <button
              type="button"
              (click)="toggleMobileLegend()"
              class="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#090a10]/80 text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300 lg:hidden"
              aria-label="Ver zonas del estadio"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
            </button>

            <!-- Botón Vista Limpia (oculta todos los botones e interfaz) -->
            <button
              type="button"
              (click)="state.toggleHudHidden()"
              class="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#090a10]/82 px-3 text-xs font-medium text-zinc-200 shadow-[0_12px_40px_rgba(0,0,0,0.5)] transition hover:border-amber-400/45 hover:text-amber-200 sm:backdrop-blur-xl"
              aria-label="Ocultar botones y dejar vista limpia"
              title="Ocultar interfaz para vista limpia"
            >
              <svg class="h-4 w-4 text-amber-300/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                <line x1="2" y1="2" x2="22" y2="22" />
              </svg>
              <span class="hidden sm:inline">Vista limpia</span>
            </button>

            @if (config.enableTicketing) {
              <div
                class="flex items-center gap-2 rounded-2xl border border-amber-400/25 bg-[#090a10]/82 px-3.5 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl"
              >
                <span class="text-xs font-semibold text-white">
                  {{ state.selectedSeats().length }}
                  <span class="font-normal text-zinc-400">
                    {{ state.selectedSeats().length === 1 ? 'lugar' : 'lugares' }}
                  </span>
                </span>
                @if (state.selectedSeats().length > 0) {
                  <span
                    class="font-mono-code ml-1 rounded-lg bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300"
                  >
                    {{ formatShortPrice(state.subtotalPrice()) }}
                  </span>
                }
              </div>

              <button
                type="button"
                (click)="state.openAdmin()"
                class="inline-flex items-center gap-2 rounded-2xl border border-white/14 bg-[#090a10]/82 px-3.5 py-2.5 text-xs font-semibold text-zinc-200 shadow-[0_12px_40px_rgba(0,0,0,0.5)] backdrop-blur-xl transition hover:border-amber-400/50 hover:text-amber-200"
              >
                <span class="hidden sm:inline">Admin</span>
              </button>
            }
          </div>

          <!-- Leyenda desplegable en móvil -->
          @if (showLegendMobile()) {
            <div
              class="flex flex-wrap justify-end gap-2.5 rounded-xl border border-white/10 bg-[#090a10]/95 px-3.5 py-2.5 text-[11px] lg:hidden"
            >
              @for (zone of zonesList; track zone.id) {
                <div class="flex items-center gap-1.5">
                  <span
                    class="h-2 w-2 rounded-full"
                    [style.background-color]="zone.dotColor"
                  ></span>
                  <span class="text-zinc-200">{{ zone.name }}</span>
                </div>
              }
            </div>
          }
        </div>
      </header>

      <!-- === ACCESOS RÁPIDOS DE NAVEGACIÓN + BARRA INFERIOR FLOTANTE (DOCK) === -->
      <div class="flex flex-col items-center justify-end gap-2.5">
        <!-- Barra de Vistas Rápidas con 1 clic (fluidez total en desktop y móvil) -->
        <nav
          class="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/10 bg-[#090a10]/94 p-1 shadow-[0_10px_35px_rgba(0,0,0,0.65)] sm:bg-[#090a10]/76 sm:backdrop-blur-xl"
          aria-label="Vistas rápidas del estadio"
        >
          <button
            type="button"
            (click)="state.exitToOverview()"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition"
            [class]="
              state.cameraMode() === 'overview'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            "
          >
            Vista Aérea
          </button>

          <button
            type="button"
            (click)="state.focusStageView()"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition"
            [class]="
              state.cameraMode() === 'stage'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            "
          >
            Escenario 360°
          </button>

          <div class="mx-0.5 h-3.5 w-px shrink-0 bg-white/12"></div>

          <button
            type="button"
            (click)="state.jumpToZonePreset('campoVip')"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition"
            [class]="
              state.cameraMode() === 'seat' && state.activeSeat()?.zoneId === 'campoVip'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            "
          >
            Mesa VIP
          </button>

          <button
            type="button"
            (click)="state.jumpToZonePreset('preferencial')"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition"
            [class]="
              state.cameraMode() === 'seat' && state.activeSeat()?.zoneId === 'preferencial'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            "
          >
            Tribuna Azul
          </button>

          <button
            type="button"
            (click)="state.jumpToZonePreset('general')"
            class="whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-medium transition"
            [class]="
              state.cameraMode() === 'seat' && state.activeSeat()?.zoneId === 'general'
                ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            "
          >
            Gradería Curva
          </button>
        </nav>

        <footer class="pointer-events-auto w-full max-w-3xl">
          <div
            class="flex flex-col items-stretch justify-between gap-2.5 rounded-2xl border border-white/12 bg-[#090a10]/95 p-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.82)] sm:flex-row sm:items-center sm:bg-[#090a10]/84 sm:px-4 sm:py-3 sm:backdrop-blur-2xl"
          >
            <!-- Info de la ubicación activa -->
            <div class="flex min-w-0 items-center justify-between gap-3 sm:justify-start">
              @if (state.activeSeat(); as active) {
                <div class="flex items-center gap-3">
                  <div
                    class="font-mono-code flex h-9 min-w-[2.6rem] shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/15 px-2 text-xs font-bold text-amber-300"
                  >
                    {{ active.id }}
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 text-xs font-semibold text-white sm:text-sm">
                      <span class="truncate text-amber-300">{{ active.zoneShortName }}</span>
                      <span class="text-zinc-600">•</span>
                      @if (active.type === 'standing') {
                        <span class="whitespace-nowrap">Mesa {{ active.id }}</span>
                      } @else {
                        <span class="whitespace-nowrap">Fila {{ active.row }}</span>
                        <span class="text-zinc-600">•</span>
                        <span class="whitespace-nowrap">Asiento {{ active.seatCode }}</span>
                      }
                    </div>
                    <div class="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span class="truncate">{{ active.section }}</span>
                      @if (config.enableTicketing) {
                        <span class="font-mono-code font-medium text-zinc-200">
                          · {{ formatPrice(active.price) }}
                        </span>
                      }
                    </div>
                  </div>
                </div>
              } @else {
                <div class="flex items-center gap-2.5 px-1 text-xs text-zinc-300">
                  <span class="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]"></span>
                  <span>Experiencia Interactiva 360° · Elige cualquier vista</span>
                </div>
              }
            </div>

            <!-- Controles de la Experiencia 3D -->
            <div class="flex flex-wrap items-center justify-end gap-2">
              <!-- Toggle Vista General / Vista en 1ª Persona -->
              <button
                type="button"
                [disabled]="!state.activeSeat() || state.isTransitioning()"
                (click)="state.toggleCameraMode()"
                class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition sm:flex-none"
                [class]="
                  !state.activeSeat()
                    ? 'cursor-not-allowed border-white/5 bg-white/[0.03] text-zinc-600'
                    : state.cameraMode() === 'seat'
                      ? 'border-white/15 bg-white/10 text-white hover:bg-white/15'
                      : 'border-amber-400/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                "
              >
                @if (state.cameraMode() === 'seat') {
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" />
                    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                  </svg>
                  <span>Vista Panorámica</span>
                } @else {
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                  <span>
                    {{
                      state.activeSeat()?.type === 'standing' ? 'Entrar a Mesa' : 'Vista 1ª Persona'
                    }}
                  </span>
                }
              </button>

              <!-- Lanzar salva instantánea de fuegos artificiales -->
              <button
                type="button"
                (click)="state.triggerFireworksSalvo()"
                class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200 transition hover:border-amber-400/65 hover:bg-amber-500/20 active:scale-[0.97] sm:flex-none"
                title="Lanzar fuegos artificiales en el cielo nocturno"
              >
                <svg class="h-3.5 w-3.5 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
                </svg>
                <span>Fuegos</span>
              </button>

              <!-- Botón protagonista: Simular Show (Concierto de Luis Vega en vivo) -->
              <button
                type="button"
                (click)="state.toggleShowMode()"
                class="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold tracking-wide transition sm:flex-none sm:text-sm"
                [class]="
                  state.isShowMode()
                    ? 'border border-amber-300/80 bg-gradient-to-r from-amber-500/30 via-rose-500/25 to-purple-500/30 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.38)]'
                    : 'cta-gold-glow bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-zinc-950 hover:brightness-110 active:scale-[0.98]'
                "
              >
                <svg
                  class="h-4 w-4"
                  [class]="state.isShowMode() ? 'animate-pulse text-amber-300' : 'text-zinc-950'"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"
                  />
                </svg>
                <span>{{ state.isShowMode() ? 'Detener Show' : 'Simular Show' }}</span>
              </button>

              <!-- Control de audio cuando el Show de YouTube está activo -->
              @if (state.isShowMode()) {
                <button
                  type="button"
                  (click)="state.toggleMute()"
                  class="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/12 text-amber-200 transition hover:bg-amber-500/22"
                  [attr.aria-label]="state.isMuted() ? 'Activar sonido del show' : 'Silenciar show'"
                  [title]="state.isMuted() ? 'Activar sonido' : 'Silenciar audio'"
                >
                  @if (state.isMuted()) {
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <line x1="22" y1="9" x2="16" y2="15" />
                      <line x1="16" y1="9" x2="22" y2="15" />
                    </svg>
                  } @else {
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  }
                </button>
              }

              @if (config.enableTicketing) {
                <button
                  type="button"
                  [disabled]="state.selectedSeats().length === 0"
                  (click)="state.openCheckout()"
                  class="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold tracking-wide transition sm:w-auto sm:text-sm"
                  [class]="
                    state.selectedSeats().length > 0
                      ? 'cta-gold-glow bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-zinc-950 hover:brightness-110'
                      : 'cursor-not-allowed bg-zinc-800/80 text-zinc-500'
                  "
                >
                  <span>Comprar Entrada</span>
                </button>
              }
            </div>
          </div>
        </footer>
      </div>
    </div>
    }
  `,
})
export class HudComponent {
  readonly state = inject(TicketingStateService);
  readonly config = CONCERT_CONFIG;
  readonly zonesList = Object.values(CONCERT_CONFIG.zones);
  readonly showLegendMobile = signal(false);

  readonly formatPrice = formatPrice;
  readonly formatShortPrice = formatShortPrice;

  toggleMobileLegend(): void {
    this.showLegendMobile.update((v) => !v);
  }
}
