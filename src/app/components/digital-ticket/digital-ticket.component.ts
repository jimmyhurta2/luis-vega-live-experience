import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';
import QRCode from 'qrcode';
import { CONCERT_CONFIG, formatPrice } from '../../config/concert.config';
import { BookingRecord } from '../../models/concert.models';
import { downloadOfficialInvoicePng } from '../../utils/invoice-printer';

@Component({
  selector: 'app-digital-ticket',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <!-- Banner de confirmación -->
      <div class="flex flex-col items-center text-center">
        <div
          class="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
        >
          <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" />
            <path stroke-linecap="round" stroke-linejoin="round" d="m9 12 2 2 4-4" />
          </svg>
        </div>
        <h2 class="font-display mt-3 text-3xl font-bold text-white">
          ¡Pago Aprobado y Factura Emitida!
        </h2>
        <p class="mt-1 text-xs text-zinc-400 sm:text-sm">
          Orden <span class="font-mono-code text-zinc-200">{{ booking().orderId }}</span> · Factura
          <span class="font-mono-code text-amber-300">{{ booking().invoice.invoiceNumber }}</span> ·
          Autorización
          <span class="font-mono-code text-emerald-300">{{ booking().payment.authCode }}</span>
        </p>
      </div>

      <!-- Tarjeta de Boleto Digital Premium -->
      <div
        class="relative overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#12131c] via-[#17131e] to-[#0d0e14] shadow-[0_24px_70px_rgba(0,0,0,0.85)]"
      >
        <div class="h-1 w-full bg-gradient-to-r from-amber-500/30 via-amber-300 to-rose-400/50"></div>

        <div class="grid grid-cols-1 md:grid-cols-[1fr_230px]">
          <div class="relative p-5 sm:p-6">
            <div class="flex items-center justify-between gap-2">
              <span
                class="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300"
              >
                E-Ticket Oficial · {{ config.tour }}
              </span>
              <span
                class="font-mono-code rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
              >
                PAGADO · {{ booking().seats.length }}
                {{ booking().seats.length === 1 ? 'ACCESO' : 'ACCESOS' }}
              </span>
            </div>

            <h3 class="font-display mt-2 text-3xl font-bold tracking-wide text-white sm:text-4xl">
              {{ config.artist }}
            </h3>

            <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
              <span>{{ config.date }} · {{ config.time }}</span>
              <span>{{ config.venue }}, {{ config.city }}</span>
            </div>

            <div class="my-4 h-px bg-white/10"></div>

            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div class="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                <p class="text-[10px] uppercase tracking-wider text-zinc-500">Zona</p>
                <p class="mt-0.5 text-xs font-semibold text-amber-300 sm:text-sm">
                  {{ uniqueZones() }}
                </p>
              </div>
              <div class="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                <p class="text-[10px] uppercase tracking-wider text-zinc-500">Fila / Acceso</p>
                <p class="font-mono-code mt-0.5 text-sm font-semibold text-white">
                  {{ uniqueRows() }}
                </p>
              </div>
              <div
                class="col-span-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 sm:col-span-1"
              >
                <p class="text-[10px] uppercase tracking-wider text-amber-200/70">Ubicación(es)</p>
                <p class="font-mono-code mt-0.5 text-sm font-bold text-amber-300">
                  {{ seatNumbers() }}
                </p>
              </div>
            </div>

            <div class="mt-4 flex flex-wrap items-end justify-between gap-3 text-xs">
              <div>
                <p class="text-[10px] uppercase tracking-wider text-zinc-500">
                  Titular · {{ booking().payment.methodLabel }}
                </p>
                <p class="mt-0.5 font-medium text-zinc-100">{{ booking().buyer.fullName }}</p>
              </div>
              <div class="text-right">
                <p class="text-[10px] uppercase tracking-wider text-zinc-500">
                  Total Facturado (IVA incl.)
                </p>
                <p class="font-mono-code mt-0.5 text-sm font-bold text-amber-300">
                  {{ formatPrice(booking().total) }}
                </p>
              </div>
            </div>
          </div>

          <div
            class="relative flex flex-col items-center justify-center border-t border-dashed border-white/15 bg-[#faf8f4] p-5 text-zinc-900 md:border-l md:border-t-0"
          >
            <div
              class="pointer-events-none absolute -top-3 left-1/2 hidden h-6 w-6 -translate-x-1/2 rounded-full bg-[#090a10] md:-left-3 md:top-1/2 md:block md:-translate-y-1/2 md:translate-x-0"
            ></div>

            <div class="rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-zinc-200">
              <canvas #qrCanvas width="156" height="156"></canvas>
            </div>

            <p class="font-mono-code mt-3 text-[11px] font-bold tracking-wider text-zinc-900">
              {{ booking().reference }}
            </p>
            <p class="mt-0.5 text-center text-[10px] text-zinc-500">
              Escanea en acceso · Puertas {{ config.doorsOpen }}
            </p>
          </div>
        </div>
      </div>

      <!-- Acciones: Volver, Descargar Factura Electrónica y Descargar Entrada -->
      <div class="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          (click)="returnToVenue.emit()"
          class="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-zinc-200 transition hover:bg-white/10"
        >
          <span>Volver al Estadio</span>
        </button>

        <div class="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            (click)="downloadInvoice()"
            class="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-5 py-3 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20"
          >
            <span>Descargar Factura ({{ booking().invoice.invoiceNumber }})</span>
          </button>

          <button
            type="button"
            (click)="downloadTicket()"
            class="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_25px_rgba(245,176,65,0.35)] transition hover:brightness-110 active:scale-[0.98]"
          >
            <span>Descargar Entrada QR</span>
          </button>
        </div>
      </div>
    </div>
  `,
})
export class DigitalTicketComponent implements AfterViewInit {
  readonly booking = input.required<BookingRecord>();
  readonly returnToVenue = output<void>();

  private readonly qrCanvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('qrCanvas');

  readonly config = CONCERT_CONFIG;
  readonly formatPrice = formatPrice;

  readonly uniqueZones = computed(() =>
    [...new Set(this.booking().seats.map((s) => s.zoneName))].join(' · ')
  );

  readonly uniqueRows = computed(() =>
    [...new Set(this.booking().seats.map((s) => (s.type === 'standing' ? 'De Pie' : s.row)))].join(
      ', '
    )
  );

  readonly seatNumbers = computed(() =>
    this.booking()
      .seats.map((s) => (s.type === 'standing' ? s.id : `${s.row}${s.seatCode}`))
      .join(', ')
  );

  ngAfterViewInit(): void {
    const b = this.booking();
    const payload = JSON.stringify({
      orderId: b.orderId,
      invoice: b.invoice.invoiceNumber,
      ref: b.reference,
      artist: CONCERT_CONFIG.artist,
      tour: CONCERT_CONFIG.tour,
      date: CONCERT_CONFIG.date,
      time: CONCERT_CONFIG.time,
      venue: CONCERT_CONFIG.venue,
      holder: b.buyer.fullName,
      seats: b.seats.map((s) => `${s.zoneShortName}:${s.id}`),
      total: b.total,
    });

    QRCode.toCanvas(this.qrCanvasRef().nativeElement, payload, {
      width: 156,
      margin: 1,
      color: { dark: '#090a10', light: '#ffffff' },
    }).catch(() => {});
  }

  downloadInvoice(): void {
    void downloadOfficialInvoicePng(this.booking().invoice);
  }

  downloadTicket(): void {
    const b = this.booking();
    const qrCanvas = this.qrCanvasRef().nativeElement;
    const out = document.createElement('canvas');
    out.width = 1280;
    out.height = 620;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    const bg = ctx.createLinearGradient(0, 0, 1280, 620);
    bg.addColorStop(0, '#0b0c12');
    bg.addColorStop(0.6, '#14111b');
    bg.addColorStop(1, '#0d0b10');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1280, 620);

    ctx.strokeStyle = 'rgba(245, 176, 65, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 1240, 580);

    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(860, 40);
    ctx.lineTo(860, 580);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#f5b041';
    ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText(`OFFICIAL E-TICKET  ·  ${CONCERT_CONFIG.tour}`, 64, 92);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 58px Georgia, serif';
    ctx.fillText(CONCERT_CONFIG.artist, 64, 162);

    ctx.fillStyle = '#a1a1aa';
    ctx.font = '400 22px Inter, sans-serif';
    ctx.fillText(`${CONCERT_CONFIG.venue} — ${CONCERT_CONFIG.city}`, 64, 208);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(64, 240, 750, 1.5);

    const drawField = (label: string, value: string, x: number, y: number, highlight = false) => {
      ctx.fillStyle = '#71717a';
      ctx.font = '600 15px Inter, sans-serif';
      ctx.fillText(label.toUpperCase(), x, y);
      ctx.fillStyle = highlight ? '#fcd34d' : '#f4f4f5';
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText(value, x, y + 32);
    };

    drawField('Zona', this.uniqueZones(), 64, 286, true);
    drawField('Fila / Acceso', this.uniqueRows(), 64, 376);
    drawField('Ubicación(es)', this.seatNumbers(), 260, 376, true);
    drawField('Fecha y Hora', `${CONCERT_CONFIG.date} · ${CONCERT_CONFIG.time}`, 64, 466);
    drawField('Titular', b.buyer.fullName, 64, 542);
    drawField('Factura / Total', `${b.invoice.invoiceNumber} · ${formatPrice(b.total)}`, 460, 542, true);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(932, 118, 276, 276);
    ctx.drawImage(qrCanvas, 950, 136, 240, 240);

    ctx.fillStyle = '#f5b041';
    ctx.font = '600 16px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(b.reference, 1070, 444);

    ctx.fillStyle = '#a1a1aa';
    ctx.font = '400 15px Inter, sans-serif';
    ctx.fillText('Presenta este código QR en el acceso', 1070, 478);
    ctx.fillText(`Apertura de puertas: ${CONCERT_CONFIG.doorsOpen}`, 1070, 504);

    const link = document.createElement('a');
    link.download = `Entrada-${CONCERT_CONFIG.artist.replace(/\s+/g, '-')}-${b.reference}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
  }
}
