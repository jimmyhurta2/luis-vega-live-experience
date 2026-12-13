import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CONCERT_CONFIG } from '../../config/concert.config';
import {
  AdminDashboardResponse,
  InvoiceRecord,
  OrderRecord,
  ZoneId,
} from '../../models/concert.models';
import { TicketingApiService } from '../../services/ticketing-api.service';
import { TicketingStateService } from '../../state/ticketing-state.service';
import { downloadOfficialInvoicePng } from '../../utils/invoice-printer';

type AdminTab = 'overview' | 'orders' | 'invoices' | 'capacity';

@Component({
  selector: 'app-admin-panel',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2.5 backdrop-blur-lg sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div
        class="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#090a10]/96 shadow-[0_32px_100px_rgba(0,0,0,0.9)]"
      >
        <!-- Header del Panel Administrativo -->
        <header
          class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-6"
        >
          <div>
            <div class="flex items-center gap-2.5">
              <span
                class="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300"
              >
                <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400"></span>
                {{
                  dashboard()?.gatewayMode === 'stripe-live'
                    ? 'Stripe Live Conectado'
                    : 'Pasarela Automatizada Activa'
                }}
              </span>
              <span class="text-[11px] text-zinc-500">
                {{ config.artist }} · {{ config.tour }}
              </span>
            </div>
            <h2 class="font-display mt-1 text-2xl font-bold text-white sm:text-3xl">
              Panel Administrativo de Ventas y Facturación
            </h2>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <a
              [href]="csvExportUrl"
              download
              class="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/22"
            >
              <span>Exportar CSV Contable</span>
            </a>

            <button
              type="button"
              (click)="loadDashboard()"
              [disabled]="loading()"
              class="rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
            >
              {{ loading() ? 'Actualizando...' : 'Actualizar' }}
            </button>

            <button
              type="button"
              (click)="state.closeAdmin()"
              class="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-white"
              aria-label="Cerrar panel administrativo"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </header>

        <!-- Barra de Tabs -->
        <nav class="flex gap-1.5 overflow-x-auto border-b border-white/10 px-5 py-2.5 sm:px-6">
          @for (tab of tabs; track tab.id) {
            <button
              type="button"
              (click)="activeTab.set(tab.id)"
              class="whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition"
              [class]="
                activeTab() === tab.id
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              "
            >
              {{ tab.label }}
            </button>
          }
        </nav>

        <!-- Contenido scrollable -->
        <div class="custom-scroll flex-1 overflow-y-auto p-5 sm:p-6">
          @if (error()) {
            <div
              class="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200"
            >
              {{ error() }}
            </div>
          }

          @if (actionNotice()) {
            <div
              class="mb-4 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200"
            >
              {{ actionNotice() }}
            </div>
          }

          @if (dashboard(); as data) {
            <!-- === TAB 1: RESUMEN Y MÉTRICAS === -->
            @if (activeTab() === 'overview') {
              <div class="space-y-6">
                <!-- 4 KPIs -->
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div class="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-500/12 to-transparent p-4">
                    <p class="text-[11px] font-medium uppercase tracking-wider text-amber-200/80">
                      Ingresos Facturados
                    </p>
                    <p class="font-mono-code mt-2 text-2xl font-bold text-amber-300">
                      \${{ data.kpis.grossRevenue.toLocaleString('es-ES', { minimumFractionDigits: 2 }) }}
                    </p>
                    <p class="mt-1 text-[11px] text-zinc-400">
                      Neto entradas: \${{ data.kpis.netTicketRevenue.toFixed(2) }} {{ config.currency }}
                    </p>
                  </div>

                  <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p class="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                      Entradas Vendidas (API)
                    </p>
                    <p class="font-mono-code mt-2 text-2xl font-bold text-white">
                      {{ data.kpis.ticketsSold }}
                      <span class="text-xs font-normal text-zinc-400">
                        ({{ data.kpis.paidOrdersCount }} órdenes)
                      </span>
                    </p>
                    <p class="mt-1 text-[11px] text-emerald-300">
                      Ticket promedio: \${{ data.kpis.averageOrderValue.toFixed(2) }}
                    </p>
                  </div>

                  <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p class="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                      Ocupación Estadio 3D
                    </p>
                    <p class="font-mono-code mt-2 text-2xl font-bold text-white">
                      {{ occupancyStats().percent }}%
                    </p>
                    <p class="mt-1 text-[11px] text-zinc-400">
                      {{ occupancyStats().occupied }} ocupados de {{ occupancyStats().total }} lugares
                    </p>
                  </div>

                  <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <p class="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                      IVA Recaudado (13%)
                    </p>
                    <p class="font-mono-code mt-2 text-2xl font-bold text-white">
                      \${{ data.kpis.totalTaxes.toFixed(2) }}
                    </p>
                    <p class="mt-1 text-[11px] text-zinc-400">
                      {{ data.kpis.activeInvoicesCount }} facturas emitidas · Servicio: \${{
                        data.kpis.totalServiceFees.toFixed(2)
                      }}
                    </p>
                  </div>
                </div>

                <!-- Desglose por Zona y por Método de Pago -->
                <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <!-- Ocupación y Ventas por Zona -->
                  <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                      Rendimiento y Aforo por Zona
                    </h3>
                    <div class="mt-4 space-y-4">
                      @for (z of zoneSummary(); track z.id) {
                        <div>
                          <div class="flex items-center justify-between text-xs">
                            <span class="font-medium text-white">{{ z.name }}</span>
                            <span class="font-mono-code text-amber-300">
                              {{ z.occupied }}/{{ z.total }} ({{ z.percent }}%) · \${{ z.revenue.toFixed(0) }}
                            </span>
                          </div>
                          <div class="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              class="h-full rounded-full transition-all duration-500"
                              [style.width.%]="z.percent"
                              [style.background-color]="z.dotColor"
                            ></div>
                          </div>
                        </div>
                      }
                    </div>
                  </div>

                  <!-- Pagos Automatizados por Método -->
                  <div class="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                      Cobros Automatizados por Método de Pago
                    </h3>
                    <div class="mt-4 space-y-3">
                      @for (pm of paymentMethodList(); track pm.key) {
                        <div
                          class="flex items-center justify-between rounded-xl border border-white/8 bg-[#0e1018] px-4 py-3"
                        >
                          <div>
                            <p class="text-xs font-semibold text-white">{{ pm.label }}</p>
                            <p class="text-[11px] text-zinc-400">
                              {{ pm.orders }} {{ pm.orders === 1 ? 'transacción' : 'transacciones' }}
                            </p>
                          </div>
                          <span class="font-mono-code text-sm font-bold text-amber-300">
                            \${{ pm.amount.toFixed(2) }}
                          </span>
                        </div>
                      }
                    </div>
                  </div>
                </div>
              </div>
            }

            <!-- === TAB 2: ÓRDENES Y PAGOS === -->
            @if (activeTab() === 'orders') {
              <div class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="text"
                    [ngModel]="searchQuery()"
                    (ngModelChange)="searchQuery.set($event)"
                    placeholder="Buscar por orden, cliente, correo o asiento (ej. VIP-03)..."
                    class="w-full max-w-md rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-400/60"
                  />

                  <div class="flex items-center gap-1.5">
                    @for (f of ['ALL', 'PAID', 'REFUNDED']; track f) {
                      <button
                        type="button"
                        (click)="statusFilter.set($any(f))"
                        class="rounded-lg px-3 py-1.5 text-[11px] font-semibold transition"
                        [class]="
                          statusFilter() === f
                            ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                            : 'bg-white/5 text-zinc-400 hover:text-white'
                        "
                      >
                        {{ f === 'ALL' ? 'Todas' : f === 'PAID' ? 'Pagadas' : 'Reembolsadas' }}
                      </button>
                    }
                  </div>
                </div>

                <div class="overflow-x-auto rounded-2xl border border-white/10">
                  <table class="w-full text-left text-xs">
                    <thead class="bg-white/[0.04] text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th class="px-4 py-3">Orden / Factura</th>
                        <th class="px-4 py-3">Cliente</th>
                        <th class="px-4 py-3">Lugares</th>
                        <th class="px-4 py-3">Pago</th>
                        <th class="px-4 py-3 text-right">Total</th>
                        <th class="px-4 py-3">Estado</th>
                        <th class="px-4 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-white/8">
                      @for (order of filteredOrders(); track order.id) {
                        <tr class="hover:bg-white/[0.02]">
                          <td class="px-4 py-3">
                            <p class="font-mono-code font-semibold text-white">{{ order.id }}</p>
                            <p class="font-mono-code text-[10px] text-amber-300/90">
                              {{ order.invoiceNumber }}
                            </p>
                          </td>
                          <td class="px-4 py-3">
                            <p class="font-medium text-zinc-100">{{ order.buyer.fullName }}</p>
                            <p class="text-[11px] text-zinc-400">{{ order.buyer.email }}</p>
                          </td>
                          <td class="px-4 py-3">
                            <div class="flex flex-wrap gap-1">
                              @for (s of order.seats; track s.id) {
                                <span
                                  class="font-mono-code rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-200"
                                >
                                  {{ s.id }}
                                </span>
                              }
                            </div>
                          </td>
                          <td class="px-4 py-3">
                            <p class="text-zinc-200">{{ order.payment.methodLabel }}</p>
                            <p class="font-mono-code text-[10px] text-zinc-500">
                              {{ order.payment.authCode }}
                            </p>
                          </td>
                          <td class="font-mono-code px-4 py-3 text-right font-semibold text-amber-300">
                            \${{ order.total.toFixed(2) }}
                          </td>
                          <td class="px-4 py-3">
                            <span
                              class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                              [class]="
                                order.status === 'PAID'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              "
                            >
                              {{ order.status === 'PAID' ? 'PAGADA' : 'REEMBOLSADA' }}
                            </span>
                          </td>
                          <td class="px-4 py-3 text-right">
                            <div class="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                (click)="downloadOrderInvoice(order)"
                                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 transition hover:bg-white/12"
                              >
                                Factura
                              </button>
                              @if (order.status === 'PAID') {
                                <button
                                  type="button"
                                  [disabled]="busyOrderId() === order.id"
                                  (click)="refundOrder(order)"
                                  class="rounded-lg border border-rose-500/35 bg-rose-500/12 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                                >
                                  {{ busyOrderId() === order.id ? '...' : 'Reembolsar' }}
                                </button>
                              }
                            </div>
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="7" class="px-4 py-8 text-center text-zinc-500">
                            No se encontraron órdenes con esos criterios.
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }

            <!-- === TAB 3: FACTURACIÓN ELECTRÓNICA === -->
            @if (activeTab() === 'invoices') {
              <div class="overflow-x-auto rounded-2xl border border-white/10">
                <table class="w-full text-left text-xs">
                  <thead class="bg-white/[0.04] text-[10px] uppercase tracking-wider text-zinc-400">
                    <tr>
                      <th class="px-4 py-3">Nº Factura</th>
                      <th class="px-4 py-3">Razón Social / NIT</th>
                      <th class="px-4 py-3">Cód. Control</th>
                      <th class="px-4 py-3 text-right">Subtotal</th>
                      <th class="px-4 py-3 text-right">IVA 13%</th>
                      <th class="px-4 py-3 text-right">Total</th>
                      <th class="px-4 py-3">Estado</th>
                      <th class="px-4 py-3 text-right">Documento</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-white/8">
                    @for (inv of data.invoices; track inv.invoiceNumber) {
                      <tr class="hover:bg-white/[0.02]">
                        <td class="px-4 py-3">
                          <p class="font-mono-code font-bold text-amber-300">
                            {{ inv.invoiceNumber }}
                          </p>
                          <p class="text-[10px] text-zinc-500">
                            {{ formatDate(inv.issuedAt) }}
                          </p>
                        </td>
                        <td class="px-4 py-3">
                          <p class="font-medium text-white">{{ inv.customer.billingName }}</p>
                          <p class="font-mono-code text-[10px] text-zinc-400">
                            NIT/CI: {{ inv.customer.taxId }}
                          </p>
                        </td>
                        <td class="font-mono-code px-4 py-3 text-[11px] text-zinc-300">
                          {{ inv.controlCode }}
                        </td>
                        <td class="font-mono-code px-4 py-3 text-right text-zinc-300">
                          \${{ inv.subtotal.toFixed(2) }}
                        </td>
                        <td class="font-mono-code px-4 py-3 text-right text-zinc-300">
                          \${{ inv.taxAmount.toFixed(2) }}
                        </td>
                        <td class="font-mono-code px-4 py-3 text-right font-bold text-white">
                          \${{ inv.total.toFixed(2) }}
                        </td>
                        <td class="px-4 py-3">
                          <span
                            class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                            [class]="
                              inv.status === 'EMITIDA'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            "
                          >
                            {{ inv.status }}
                          </span>
                        </td>
                        <td class="px-4 py-3 text-right">
                          <button
                            type="button"
                            (click)="downloadInvoice(inv)"
                            class="rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/22"
                          >
                            Descargar PNG
                          </button>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }

            <!-- === TAB 4: CONTROL DE AFORO 3D EN TIEMPO REAL === -->
            @if (activeTab() === 'capacity') {
              <div class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div class="flex flex-wrap items-center gap-2">
                    @for (z of zoneFilterOptions; track z.id) {
                      <button
                        type="button"
                        (click)="capacityZoneFilter.set(z.id)"
                        class="rounded-xl px-3.5 py-2 text-xs font-semibold transition"
                        [class]="
                          capacityZoneFilter() === z.id
                            ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40'
                            : 'bg-white/5 text-zinc-400 hover:text-white'
                        "
                      >
                        {{ z.label }}
                      </button>
                    }
                    <input
                      type="text"
                      [ngModel]="capacitySearch()"
                      (ngModelChange)="capacitySearch.set($event)"
                      placeholder="Filtrar ID o fila (ej. M-015, TA12, GC28)..."
                      class="w-56 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-400/60"
                    />
                  </div>
                  <p class="text-[11px] text-zinc-400">
                    Mostrando {{ filteredCapacitySeats().length }} lugares · Clic para bloquear o liberar en el 3D.
                  </p>
                </div>

                <div class="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
                  @for (seat of filteredCapacitySeats(); track seat.id) {
                    <button
                      type="button"
                      (click)="toggleSeatLock(seat.id, !seat.occupied)"
                      class="rounded-xl border px-2 py-2 text-center transition"
                      [class]="
                        seat.occupied
                          ? 'border-zinc-700 bg-zinc-900/90 text-zinc-500 hover:border-emerald-400/40 hover:text-emerald-300'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200'
                      "
                      [title]="seat.occupied ? 'Clic para liberar' : 'Clic para bloquear'"
                    >
                      <span class="font-mono-code block text-xs font-bold">{{ seat.id }}</span>
                      <span class="block text-[9px] uppercase">
                        {{ seat.occupied ? 'Ocupado' : 'Libre' }}
                      </span>
                    </button>
                  }
                </div>
              </div>
            }
          } @else {
            <div class="flex h-52 items-center justify-center text-sm text-zinc-400">
              Cargando métricas y facturación en tiempo real...
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class AdminPanelComponent implements OnInit {
  readonly state = inject(TicketingStateService);
  private readonly api = inject(TicketingApiService);

  readonly config = CONCERT_CONFIG;
  readonly csvExportUrl = this.api.getCsvExportUrl();

  readonly activeTab = signal<AdminTab>('overview');
  readonly dashboard = signal<AdminDashboardResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly actionNotice = signal<string | null>(null);
  readonly busyOrderId = signal<string | null>(null);

  readonly searchQuery = signal('');
  readonly statusFilter = signal<'ALL' | 'PAID' | 'REFUNDED'>('ALL');
  readonly capacityZoneFilter = signal<ZoneId>('campoVip');
  readonly capacitySearch = signal('');

  readonly tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Resumen y Métricas' },
    { id: 'orders', label: 'Órdenes y Pagos' },
    { id: 'invoices', label: 'Facturación Electrónica' },
    { id: 'capacity', label: 'Control de Aforo 3D' },
  ];

  readonly zoneFilterOptions: Array<{ id: ZoneId; label: string }> = [
    { id: 'campoVip', label: '300 Mesas VIP (12 sillas)' },
    { id: 'preferencial', label: 'Tribuna Azul (28 Filas)' },
    { id: 'general', label: 'Gradería Curva (28 Filas)' },
  ];

  readonly occupancyStats = computed(() => {
    const seats = this.state.seats();
    const total = seats.length;
    const occupied = seats.filter((s) => s.occupied).length;
    const percent = total ? Math.round((occupied / total) * 100) : 0;
    return { total, occupied, percent };
  });

  readonly zoneSummary = computed(() => {
    const seats = this.state.seats();
    const dash = this.dashboard();
    return Object.values(CONCERT_CONFIG.zones).map((z) => {
      const zSeats = seats.filter((s) => s.zoneId === z.id);
      const occupied = zSeats.filter((s) => s.occupied).length;
      const total = zSeats.length;
      const percent = total ? Math.round((occupied / total) * 100) : 0;
      const revenue = dash?.byZone[z.id]?.revenue ?? 0;
      return { id: z.id, name: z.name, dotColor: z.dotColor, occupied, total, percent, revenue };
    });
  });

  readonly paymentMethodList = computed(() => {
    const dash = this.dashboard();
    if (!dash) return [];
    return (['card', 'qr', 'express'] as const).map((key) => ({
      key,
      ...dash.byPaymentMethod[key],
    }));
  });

  readonly filteredOrders = computed(() => {
    const orders = this.dashboard()?.orders ?? [];
    const q = this.searchQuery().trim().toLowerCase();
    const st = this.statusFilter();

    return orders.filter((o) => {
      if (st !== 'ALL' && o.status !== st) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.invoiceNumber.toLowerCase().includes(q) ||
        o.buyer.fullName.toLowerCase().includes(q) ||
        o.buyer.email.toLowerCase().includes(q) ||
        o.seats.some((s) => s.id.toLowerCase().includes(q))
      );
    });
  });

  readonly filteredCapacitySeats = computed(() => {
    const zone = this.capacityZoneFilter();
    const q = this.capacitySearch().trim().toLowerCase();
    const list = this.state.seats().filter((s) => {
      if (s.zoneId !== zone) return false;
      if (!q) return true;
      return s.id.toLowerCase().includes(q) || s.row.toLowerCase().includes(q);
    });
    return list.slice(0, 150);
  });

  ngOnInit(): void {
    void this.loadDashboard();
  }

  async loadDashboard(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const data = await this.api.getAdminDashboard();
      this.dashboard.set(data);
      this.state.applyServerSeatOverrides(data.soldSeatIds, data.releasedSeatIds);
      this.state.paidOrdersCount.set(data.kpis.paidOrdersCount);
    } catch {
      this.error.set(
        'No se pudo cargar el backend administrativo (/api/admin/dashboard). Asegúrate de que el servidor Express esté ejecutándose en el puerto 3001.'
      );
    } finally {
      this.loading.set(false);
    }
  }

  async refundOrder(order: OrderRecord): Promise<void> {
    this.busyOrderId.set(order.id);
    this.actionNotice.set(null);
    this.error.set(null);
    try {
      const result = await this.api.refundOrder(order.id);
      this.actionNotice.set(
        `Orden ${order.id} reembolsada, factura ${order.invoiceNumber} anulada y lugares liberados en 3D: ${result.releasedIds.join(', ')}.`
      );
      await this.loadDashboard();
    } catch {
      this.error.set(`No se pudo procesar el reembolso de la orden ${order.id}.`);
    } finally {
      this.busyOrderId.set(null);
    }
  }

  async toggleSeatLock(seatId: string, occupied: boolean): Promise<void> {
    this.error.set(null);
    try {
      const res = await this.api.setSeatOccupancy(seatId, occupied);
      this.state.applyServerSeatOverrides(res.soldSeatIds, res.releasedSeatIds);
      this.actionNotice.set(
        `Lugar ${seatId} marcado como ${occupied ? 'OCUPADO / BLOQUEADO' : 'DISPONIBLE'} en tiempo real.`
      );
    } catch {
      this.error.set(`No se pudo actualizar el estado del lugar ${seatId}.`);
    }
  }

  downloadInvoice(invoice: InvoiceRecord): void {
    void downloadOfficialInvoicePng(invoice);
  }

  downloadOrderInvoice(order: OrderRecord): void {
    const inv = this.dashboard()?.invoices.find((i) => i.orderId === order.id);
    if (inv) {
      void downloadOfficialInvoicePng(inv);
    }
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
