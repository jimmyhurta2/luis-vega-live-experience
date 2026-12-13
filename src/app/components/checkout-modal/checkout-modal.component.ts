import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import QRCode from 'qrcode';
import {
  CONCERT_CONFIG,
  formatPrice,
  formatShortPrice,
} from '../../config/concert.config';
import { BookingRecord, PaymentMethod } from '../../models/concert.models';
import { TicketingApiService } from '../../services/ticketing-api.service';
import { TicketingStateService } from '../../state/ticketing-state.service';
import { DigitalTicketComponent } from '../digital-ticket/digital-ticket.component';

@Component({
  selector: 'app-checkout-modal',
  standalone: true,
  imports: [ReactiveFormsModule, DigitalTicketComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-3 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div
        class="custom-scroll relative max-h-[92vh] w-full overflow-y-auto rounded-3xl border border-white/12 bg-[#0b0c12]/96 p-5 shadow-[0_30px_90px_rgba(0,0,0,0.88)] backdrop-blur-2xl sm:p-7"
        [class]="step() === 3 ? 'max-w-3xl' : 'max-w-3xl'"
      >
        <!-- Cerrar -->
        <button
          type="button"
          (click)="handleClose()"
          class="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Cerrar modal"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>

        @if (step() !== 3) {
          <!-- Indicador de pasos -->
          <div class="pr-10">
            <div class="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em]">
              <span [class]="step() === 1 ? 'text-amber-300' : 'text-emerald-400'">
                1. Datos y Facturación
              </span>
              <span class="text-zinc-600">→</span>
              <span [class]="step() === 2 ? 'text-amber-300' : 'text-zinc-500'">
                2. Pago Automatizado
              </span>
              <span class="text-zinc-600">→</span>
              <span class="text-zinc-500">3. Boleto QR + Factura</span>
            </div>
            <h2 class="font-display mt-1 text-3xl font-bold text-white">
              {{ step() === 1 ? 'Resumen y Datos Fiscales' : 'Pasarela de Pago Automatizada' }}
            </h2>
            <p class="mt-0.5 text-xs text-zinc-400">
              {{ config.artist }} — {{ config.tour }} · {{ config.date }}
            </p>
          </div>

          @if (errorMessage()) {
            <div
              class="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200"
            >
              {{ errorMessage() }}
            </div>
          }

          <div class="mt-5 grid grid-cols-1 gap-6 md:grid-cols-[1fr_1.1fr]">
            <!-- Columna izquierda: Resumen de entradas y desglose fiscal -->
            <div
              class="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4"
            >
              <div>
                <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Lugares Seleccionados ({{ state.selectedSeats().length }})
                </h3>

                @if (state.selectedSeats().length === 0) {
                  <p class="mt-4 text-xs text-zinc-500">
                    No hay lugares seleccionados. Vuelve al estadio para elegir tus entradas.
                  </p>
                } @else {
                  <ul class="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1 custom-scroll">
                    @for (seat of state.selectedSeats(); track seat.id) {
                      <li
                        class="flex items-center justify-between rounded-xl border border-white/8 bg-[#0f1018] px-3 py-2"
                      >
                        <div>
                          <div class="flex items-center gap-2">
                            <span
                              class="font-mono-code rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-bold text-amber-300"
                            >
                              {{ seat.id }}
                            </span>
                            <span class="text-xs font-medium text-white">
                              {{
                                seat.type === 'standing'
                                  ? 'Campo VIP (De Pie)'
                                  : 'Fila ' + seat.row + ' · Asiento ' + seat.seatCode
                              }}
                            </span>
                          </div>
                          <p class="mt-0.5 text-[11px] text-zinc-400">{{ seat.section }}</p>
                        </div>

                        <div class="flex items-center gap-2">
                          <span class="font-mono-code text-xs font-semibold text-zinc-200">
                            {{ formatShortPrice(seat.price) }}
                          </span>
                          @if (step() === 1) {
                            <button
                              type="button"
                              (click)="state.removeSeat(seat.id)"
                              class="rounded-lg p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                              [attr.aria-label]="'Quitar ' + seat.id"
                            >
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              </svg>
                            </button>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                }
              </div>

              <!-- Desglose fiscal automatizado -->
              <div class="mt-5 space-y-1.5 border-t border-white/10 pt-3.5 text-xs">
                <div class="flex items-center justify-between text-zinc-400">
                  <span>Subtotal entradas</span>
                  <span class="font-mono-code text-zinc-200">
                    \${{ state.subtotalPrice().toFixed(2) }}
                  </span>
                </div>
                <div class="flex items-center justify-between text-zinc-400">
                  <span>Cargo de servicio (5%)</span>
                  <span class="font-mono-code text-zinc-200">
                    \${{ state.serviceFee().toFixed(2) }}
                  </span>
                </div>
                <div class="flex items-center justify-between text-zinc-400">
                  <span>IVA electrónico (13%)</span>
                  <span class="font-mono-code text-zinc-200">
                    \${{ state.taxAmount().toFixed(2) }}
                  </span>
                </div>
                <div class="mt-2 flex items-baseline justify-between border-t border-white/10 pt-2.5">
                  <span class="text-sm font-medium text-zinc-100">Total a pagar</span>
                  <span class="font-mono-code text-xl font-bold text-amber-300">
                    \${{ state.totalPrice().toFixed(2) }} {{ config.currency }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Columna derecha: Paso 1 (Datos) o Paso 2 (Pago Automatizado) -->
            @if (step() === 1) {
              <form
                [formGroup]="buyerForm"
                (ngSubmit)="goToPaymentStep()"
                class="flex flex-col justify-between space-y-4"
                novalidate
              >
                <div class="space-y-3">
                  <div>
                    <label class="mb-1 block text-xs font-medium text-zinc-300">
                      Nombre completo del titular *
                    </label>
                    <input
                      type="text"
                      formControlName="fullName"
                      placeholder="Ej. Valeria Mendoza"
                      class="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-400/60"
                    />
                    @if (showBuyerError('fullName')) {
                      <p class="mt-1 text-[11px] text-rose-400">Ingresa tu nombre completo</p>
                    }
                  </div>

                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label class="mb-1 block text-xs font-medium text-zinc-300">
                        Correo electrónico *
                      </label>
                      <input
                        type="email"
                        formControlName="email"
                        placeholder="valeria@correo.com"
                        class="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-400/60"
                      />
                      @if (showBuyerError('email')) {
                        <p class="mt-1 text-[11px] text-rose-400">Correo inválido</p>
                      }
                    </div>
                    <div>
                      <label class="mb-1 block text-xs font-medium text-zinc-300">
                        WhatsApp / Teléfono *
                      </label>
                      <input
                        type="tel"
                        formControlName="phone"
                        placeholder="+591 71234567"
                        class="w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-amber-400/60"
                      />
                      @if (showBuyerError('phone')) {
                        <p class="mt-1 text-[11px] text-rose-400">Teléfono inválido</p>
                      }
                    </div>
                  </div>

                  <div class="rounded-xl border border-white/10 bg-white/[0.025] p-3">
                    <p class="text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                      Datos de Facturación Automática
                    </p>
                    <div class="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label class="mb-1 block text-[11px] text-zinc-400">NIT / CI</label>
                        <input
                          type="text"
                          formControlName="taxId"
                          placeholder="Ej. 4829104"
                          class="w-full rounded-lg border border-white/10 bg-[#0d0e16] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-400/50"
                        />
                      </div>
                      <div>
                        <label class="mb-1 block text-[11px] text-zinc-400">
                          Razón Social (opcional)
                        </label>
                        <input
                          type="text"
                          formControlName="billingName"
                          placeholder="Mismo que el titular"
                          class="w-full rounded-lg border border-white/10 bg-[#0d0e16] px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-400/50"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  [disabled]="state.selectedSeats().length === 0"
                  class="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_25px_rgba(245,176,65,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Continuar al Pago Automatizado →</span>
                </button>
              </form>
            } @else {
              <!-- Paso 2: Pasarela de Pago Automatizada -->
              <div class="flex flex-col justify-between space-y-4">
                <div>
                  <!-- Selector de método de pago -->
                  <div class="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      (click)="selectPaymentMethod('card')"
                      class="rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition"
                      [class]="
                        paymentMethod() === 'card'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25'
                      "
                    >
                      Tarjeta
                    </button>
                    <button
                      type="button"
                      (click)="selectPaymentMethod('qr')"
                      class="rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition"
                      [class]="
                        paymentMethod() === 'qr'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25'
                      "
                    >
                      QR Bancario
                    </button>
                    <button
                      type="button"
                      (click)="selectPaymentMethod('express')"
                      class="rounded-xl border px-2.5 py-2.5 text-center text-xs font-semibold transition"
                      [class]="
                        paymentMethod() === 'express'
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25'
                      "
                    >
                      Express Pay
                    </button>
                  </div>

                  <!-- Contenido por método de pago -->
                  @if (paymentMethod() === 'card') {
                    <form [formGroup]="cardForm" class="mt-4 space-y-3">
                      <div>
                        <label class="mb-1 block text-xs text-zinc-400">Número de Tarjeta</label>
                        <input
                          type="text"
                          formControlName="cardNumber"
                          maxlength="19"
                          placeholder="4242 4242 4242 4242"
                          class="font-mono-code w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400/60"
                        />
                      </div>
                      <div class="grid grid-cols-2 gap-3">
                        <div>
                          <label class="mb-1 block text-xs text-zinc-400">Vencimiento</label>
                          <input
                            type="text"
                            formControlName="expiry"
                            maxlength="5"
                            placeholder="10/29"
                            class="font-mono-code w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400/60"
                          />
                        </div>
                        <div>
                          <label class="mb-1 block text-xs text-zinc-400">CVC</label>
                          <input
                            type="password"
                            formControlName="cvc"
                            maxlength="4"
                            placeholder="424"
                            class="font-mono-code w-full rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400/60"
                          />
                        </div>
                      </div>
                      <p class="text-[11px] text-zinc-500">
                        Procesamiento cifrado con emisión automática de factura electrónica al instante.
                      </p>
                    </form>
                  } @else if (paymentMethod() === 'qr') {
                    <div
                      class="mt-4 flex flex-col items-center rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center"
                    >
                      <div class="rounded-xl bg-white p-2">
                        <canvas #paymentQrCanvas width="136" height="136"></canvas>
                      </div>
                      <p class="mt-2.5 text-xs font-medium text-white">
                        Escanea desde tu banca móvil y confirma el pago
                      </p>
                      <p class="font-mono-code mt-0.5 text-xs text-amber-300">
                        Monto exacto: \${{ state.totalPrice().toFixed(2) }} {{ config.currency }}
                      </p>
                    </div>
                  } @else {
                    <div
                      class="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-center"
                    >
                      <p class="text-sm font-semibold text-white">Apple Pay / Google Pay Express</p>
                      <p class="mt-1 text-xs text-zinc-300">
                        Autorización biométrica instantánea y emisión inmediata de factura y boleto QR.
                      </p>
                    </div>
                  }
                </div>

                <div class="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    [disabled]="isProcessing()"
                    (click)="step.set(1)"
                    class="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
                  >
                    ← Volver
                  </button>

                  <button
                    type="button"
                    [disabled]="isProcessing()"
                    (click)="processPayment()"
                    class="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-[0_0_25px_rgba(245,176,65,0.35)] transition hover:brightness-110 disabled:opacity-50"
                  >
                    @if (isProcessing()) {
                      <span
                        class="h-4 w-4 animate-spin rounded-full border-2 border-zinc-900 border-t-transparent"
                      ></span>
                      <span>Autorizando y Facturando...</span>
                    } @else {
                      <span>
                        Pagar \${{ state.totalPrice().toFixed(2) }} {{ config.currency }}
                      </span>
                    }
                  </button>
                </div>
              </div>
            }
          </div>
        } @else if (confirmedBooking(); as booking) {
          <app-digital-ticket
            [booking]="booking"
            (returnToVenue)="handleFinishAndReturn()"
          />
        }
      </div>
    </div>
  `,
})
export class CheckoutModalComponent {
  readonly state = inject(TicketingStateService);
  private readonly api = inject(TicketingApiService);
  private readonly fb = inject(FormBuilder);

  private readonly paymentQrCanvas = viewChild<ElementRef<HTMLCanvasElement>>('paymentQrCanvas');

  readonly config = CONCERT_CONFIG;
  readonly formatPrice = formatPrice;
  readonly formatShortPrice = formatShortPrice;

  readonly step = signal<1 | 2 | 3>(1);
  readonly paymentMethod = signal<PaymentMethod>('card');
  readonly isProcessing = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly confirmedBooking = signal<BookingRecord | null>(null);

  readonly buyerForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(3)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.minLength(7)]],
    taxId: [''],
    billingName: [''],
  });

  readonly cardForm = this.fb.nonNullable.group({
    cardNumber: ['4242 4242 4242 4242', [Validators.required, Validators.minLength(12)]],
    expiry: ['10/29', [Validators.required, Validators.minLength(4)]],
    cvc: ['424', [Validators.required, Validators.minLength(3)]],
  });

  constructor() {
    effect(() => {
      if (this.step() === 2 && this.paymentMethod() === 'qr') {
        const ref = this.paymentQrCanvas();
        if (!ref) return;
        const payload = JSON.stringify({
          merchant: CONCERT_CONFIG.venue,
          event: CONCERT_CONFIG.artist,
          amount: this.state.totalPrice(),
          currency: CONCERT_CONFIG.currency,
          seats: this.state.selectedSeats().map((s) => s.id),
        });
        QRCode.toCanvas(ref.nativeElement, payload, { width: 136, margin: 1 }).catch(() => {});
      }
    });
  }

  showBuyerError(field: 'fullName' | 'email' | 'phone'): boolean {
    const c = this.buyerForm.controls[field];
    return c.invalid && (c.touched || c.dirty);
  }

  selectPaymentMethod(method: PaymentMethod): void {
    this.paymentMethod.set(method);
    this.errorMessage.set(null);
  }

  goToPaymentStep(): void {
    this.errorMessage.set(null);
    if (this.state.selectedSeats().length === 0) return;
    if (this.buyerForm.invalid) {
      this.buyerForm.markAllAsTouched();
      return;
    }
    this.step.set(2);
  }

  async processPayment(): Promise<void> {
    this.errorMessage.set(null);
    const method = this.paymentMethod();

    if (method === 'card' && this.cardForm.invalid) {
      this.errorMessage.set('Verifica los datos de tu tarjeta antes de continuar.');
      return;
    }

    const buyerRaw = this.buyerForm.getRawValue();
    const cardDigits = this.cardForm.controls.cardNumber.value.replace(/\D/g, '');
    const cardLast4 = cardDigits.slice(-4) || '4242';
    const cardBrand = cardDigits.startsWith('5') ? 'Mastercard' : 'Visa';
    const seatsSnapshot = [...this.state.selectedSeats()];

    this.isProcessing.set(true);
    try {
      const response = await this.api.checkout({
        buyer: {
          fullName: buyerRaw.fullName.trim(),
          email: buyerRaw.email.trim(),
          phone: buyerRaw.phone.trim(),
          taxId: buyerRaw.taxId.trim() || 'S/N',
          billingName: buyerRaw.billingName.trim() || buyerRaw.fullName.trim(),
        },
        seats: seatsSnapshot,
        payment: {
          method,
          cardLast4,
          cardBrand,
        },
      });

      this.confirmedBooking.set({
        orderId: response.order.id,
        reference: response.order.reference,
        buyer: response.order.buyer,
        seats: seatsSnapshot,
        subtotal: response.order.subtotal,
        serviceFee: response.order.serviceFee,
        taxAmount: response.order.taxAmount,
        total: response.order.total,
        payment: response.order.payment,
        invoice: response.invoice,
        createdAt: response.order.createdAt,
      });

      this.step.set(3);
    } catch (err: unknown) {
      const apiMsg =
        typeof err === 'object' && err !== null && 'error' in err
          ? (err as { error?: { error?: string } }).error?.error
          : null;
      this.errorMessage.set(
        apiMsg || 'No se pudo conectar con el servidor de pagos. Verifica que la API esté activa.'
      );
    } finally {
      this.isProcessing.set(false);
    }
  }

  handleClose(): void {
    if (this.step() === 3) {
      this.handleFinishAndReturn();
    } else {
      this.state.closeCheckout();
    }
  }

  handleFinishAndReturn(): void {
    const booking = this.confirmedBooking();
    if (booking) {
      this.state.completeBooking(booking.seats.map((s) => s.id));
    } else {
      this.state.closeCheckout();
    }
  }
}
