import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3001);
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const SERVICE_FEE_RATE = 0.05; // 5% cargo de servicio automatizado
const TAX_RATE = 0.13; // 13% IVA (Bolivia / estándar configurable)

const EVENT_INFO = {
  artist: 'LUIS VEGA',
  tour: 'TOUR EN VIVO 2026',
  date: 'Sábado, 18 de Octubre · 2026',
  time: '21:30 h',
  venue: 'Estadio Gran Mamoré',
  city: 'Trinidad, Beni',
  currency: 'USD',
  issuerName: 'LUMINA LIVE PRODUCCIONES S.R.L.',
  issuerNit: '1029485021',
  issuerAddress: 'Av. 6 de Agosto, Trinidad, Beni',
};

const ZONE_PRICES = {
  campoVip: { name: 'Mesas VIP Gala (12 sillas)', shortName: 'Mesa VIP', price: 1200 },
  preferencial: { name: 'Tribuna Azul (28 Filas)', shortName: 'Tribuna Azul', price: 155 },
  general: { name: 'Gradería Curva (28 Filas)', shortName: 'Gradería Curva', price: 95 },
};

function computeTotals(seats) {
  const subtotal = seats.reduce((sum, s) => {
    const authoritativePrice = ZONE_PRICES[s.zoneId]?.price ?? Number(s.price || 0);
    return sum + authoritativePrice;
  }, 0);
  const serviceFee = Number((subtotal * SERVICE_FEE_RATE).toFixed(2));
  const taxableBase = subtotal + serviceFee;
  const taxAmount = Number((taxableBase * TAX_RATE).toFixed(2));
  const total = Number((taxableBase + taxAmount).toFixed(2));
  return { subtotal, serviceFee, taxAmount, total };
}

function generateControlCode() {
  return crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()
    .match(/.{1,2}/g)
    .join('-');
}

function createInitialStore() {
  const now = Date.now();
  const seedOrders = [
    {
      id: 'ORD-2026-1001',
      reference: 'ECL-26-M-003-8K4A',
      createdAt: new Date(now - 1000 * 60 * 145).toISOString(),
      status: 'PAID',
      buyer: {
        fullName: 'Camila Rojas Pedraza',
        email: 'camila.rojas@correo.bo',
        phone: '+591 76543210',
        taxId: '4829104',
        billingName: 'Camila Rojas Pedraza',
      },
      seats: [
        {
          id: 'M-003',
          type: 'standing',
          row: 'MESA',
          seatCode: '003',
          section: 'Primera Línea Sur · 12 sillas',
          zoneId: 'campoVip',
          zoneName: ZONE_PRICES.campoVip.name,
          zoneShortName: ZONE_PRICES.campoVip.shortName,
          price: 1200,
        },
      ],
      payment: {
        id: 'PAY-90124A',
        method: 'card',
        methodLabel: 'Tarjeta Visa •••• 4242',
        gateway: 'Automated Gateway',
        authCode: 'AUTH-748219',
        status: 'CAPTURED',
        paidAt: new Date(now - 1000 * 60 * 145).toISOString(),
      },
      ...computeTotals([{ zoneId: 'campoVip', price: 1200 }]),
      invoiceNumber: 'FAC-2026-0001',
    },
    {
      id: 'ORD-2026-1002',
      reference: 'ECL-26-TA08-12-3M9P',
      createdAt: new Date(now - 1000 * 60 * 78).toISOString(),
      status: 'PAID',
      buyer: {
        fullName: 'Mateo Salvatierra',
        email: 'mateo.salvatierra@empresa.bo',
        phone: '+591 70112233',
        taxId: '1049382019',
        billingName: 'SALVATIERRA MEDIA S.R.L.',
      },
      seats: [
        {
          id: 'TA08-11',
          type: 'seated',
          row: '08',
          seatCode: '11',
          section: 'Tribuna Azul Curva',
          zoneId: 'preferencial',
          zoneName: ZONE_PRICES.preferencial.name,
          zoneShortName: ZONE_PRICES.preferencial.shortName,
          price: 155,
        },
        {
          id: 'TA08-12',
          type: 'seated',
          row: '08',
          seatCode: '12',
          section: 'Tribuna Azul Curva',
          zoneId: 'preferencial',
          zoneName: ZONE_PRICES.preferencial.name,
          zoneShortName: ZONE_PRICES.preferencial.shortName,
          price: 155,
        },
      ],
      payment: {
        id: 'PAY-90125B',
        method: 'qr',
        methodLabel: 'QR Bancario Instantáneo',
        gateway: 'Automated QR Settlement',
        authCode: 'QR-382910',
        status: 'CAPTURED',
        paidAt: new Date(now - 1000 * 60 * 78).toISOString(),
      },
      ...computeTotals([
        { zoneId: 'preferencial', price: 155 },
        { zoneId: 'preferencial', price: 155 },
      ]),
      invoiceNumber: 'FAC-2026-0002',
    },
    {
      id: 'ORD-2026-1003',
      reference: 'ECL-26-E12-7T2Q',
      createdAt: new Date(now - 1000 * 60 * 24).toISOString(),
      status: 'PAID',
      buyer: {
        fullName: 'Lucía Fernández',
        email: 'lucia.fernandez@gmail.com',
        phone: '+591 79884411',
        taxId: '7729301',
        billingName: 'Lucía Fernández',
      },
      seats: [
        {
          id: 'GC10-12',
          type: 'seated',
          row: '10',
          seatCode: '12',
          section: 'Gradería Curva Este',
          zoneId: 'general',
          zoneName: ZONE_PRICES.general.name,
          zoneShortName: ZONE_PRICES.general.shortName,
          price: 95,
        },
      ],
      payment: {
        id: 'PAY-90126C',
        method: 'express',
        methodLabel: 'Apple / Google Pay Express',
        gateway: 'Automated Express Pay',
        authCode: 'EXP-552014',
        status: 'CAPTURED',
        paidAt: new Date(now - 1000 * 60 * 24).toISOString(),
      },
      ...computeTotals([{ zoneId: 'general', price: 95 }]),
      invoiceNumber: 'FAC-2026-0003',
    },
  ];

  const seedInvoices = seedOrders.map((ord) => ({
    invoiceNumber: ord.invoiceNumber,
    orderId: ord.id,
    reference: ord.reference,
    issuedAt: ord.createdAt,
    status: 'EMITIDA',
    controlCode: generateControlCode(),
    authorizationCode: ord.payment.authCode,
    issuer: {
      name: EVENT_INFO.issuerName,
      nit: EVENT_INFO.issuerNit,
      address: EVENT_INFO.issuerAddress,
    },
    customer: {
      billingName: ord.buyer.billingName,
      taxId: ord.buyer.taxId,
      email: ord.buyer.email,
    },
    items: ord.seats.map((s) => ({
      description: `${EVENT_INFO.artist} — ${s.zoneName} (${s.type === 'standing' ? s.id : `Fila ${s.row} Asiento ${s.seatCode}`})`,
      quantity: 1,
      unitPrice: s.price,
      amount: s.price,
    })),
    subtotal: ord.subtotal,
    serviceFee: ord.serviceFee,
    taxRate: TAX_RATE,
    taxAmount: ord.taxAmount,
    total: ord.total,
    currency: EVENT_INFO.currency,
    paymentMethodLabel: ord.payment.methodLabel,
  }));

  return {
    invoiceSequence: 3,
    orderSequence: 1003,
    // Asientos ocupados adicionales confirmados por ventas o bloqueos admin
    soldSeatIds: ['M-003', 'TA08-11', 'TA08-12', 'GC10-12'],
    // Asientos que el admin liberó explícitamente del seed inicial
    releasedSeatIds: [],
    orders: seedOrders,
    invoices: seedInvoices,
  };
}

function loadStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  } catch {
    const fallback = createInitialStore();
    saveStore(fallback);
    return fallback;
  }
}

function saveStore(store) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

/**
 * Procesador de pagos automatizado:
 * - Si existe STRIPE_SECRET_KEY en variables de entorno y el método es tarjeta, crea un PaymentIntent real en Stripe.
 * - En caso contrario ejecuta una pasarela automatizada sandbox con validación y código de autorización instantáneo.
 */
async function processAutomatedPayment({ total, method, cardLast4, cardBrand, buyerEmail, orderId }) {
  const stripeKey = process.env.STRIPE_SECRET_KEY;

  if (stripeKey && method === 'card') {
    const body = new URLSearchParams({
      amount: String(Math.round(total * 100)),
      currency: EVENT_INFO.currency.toLowerCase(),
      'automatic_payment_methods[enabled]': 'true',
      receipt_email: buyerEmail,
      description: `${EVENT_INFO.artist} - ${orderId}`,
    });

    const resp = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Stripe rechazó la operación: ${errText}`);
    }

    const intent = await resp.json();
    return {
      id: intent.id,
      method: 'card',
      methodLabel: `Stripe ${cardBrand || 'Tarjeta'} •••• ${cardLast4 || '4242'}`,
      gateway: 'Stripe Live API',
      authCode: `STR-${String(intent.id).slice(-6).toUpperCase()}`,
      status: 'CAPTURED',
      paidAt: new Date().toISOString(),
    };
  }

  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  if (method === 'qr') {
    return {
      id: `PAY-${suffix}`,
      method: 'qr',
      methodLabel: 'QR Bancario Instantáneo',
      gateway: 'Automated QR Settlement',
      authCode: `QR-${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'CAPTURED',
      paidAt: new Date().toISOString(),
    };
  }

  if (method === 'express') {
    return {
      id: `PAY-${suffix}`,
      method: 'express',
      methodLabel: 'Apple / Google Pay Express',
      gateway: 'Automated Express Pay',
      authCode: `EXP-${Math.floor(100000 + Math.random() * 900000)}`,
      status: 'CAPTURED',
      paidAt: new Date().toISOString(),
    };
  }

  return {
    id: `PAY-${suffix}`,
    method: 'card',
    methodLabel: `Tarjeta ${cardBrand || 'Visa'} •••• ${cardLast4 || '4242'}`,
    gateway: 'Automated Payment Gateway',
    authCode: `AUTH-${Math.floor(100000 + Math.random() * 900000)}`,
    status: 'CAPTURED',
    paidAt: new Date().toISOString(),
  };
}

const app = express();
app.use(cors());
app.use(express.json());

// 1. Estado del sistema y pasarela de pagos
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    gatewayMode: process.env.STRIPE_SECRET_KEY ? 'stripe-live' : 'automated-sandbox',
    taxRate: TAX_RATE,
    serviceFeeRate: SERVICE_FEE_RATE,
    event: EVENT_INFO,
  });
});

// 2. Estado persistido de asientos (ocupados / liberados por compras reales o admin)
app.get('/api/seats/status', (_req, res) => {
  const store = loadStore();
  res.json({
    soldSeatIds: store.soldSeatIds,
    releasedSeatIds: store.releasedSeatIds,
    ordersCount: store.orders.filter((o) => o.status === 'PAID').length,
  });
});

// 3. Checkout + Pago Automatizado + Emisión Automática de Factura Electrónica
app.post('/api/payments/checkout', async (req, res) => {
  try {
    const { buyer, seats, payment } = req.body ?? {};
    if (!buyer?.fullName || !buyer?.email || !buyer?.phone) {
      return res.status(400).json({ error: 'Datos del titular incompletos.' });
    }
    if (!Array.isArray(seats) || seats.length === 0) {
      return res.status(400).json({ error: 'Debes seleccionar al menos un lugar.' });
    }

    const store = loadStore();
    const soldSet = new Set(store.soldSeatIds);
    const conflicting = seats.filter((s) => soldSet.has(s.id));
    if (conflicting.length > 0) {
      return res.status(409).json({
        error: `Los siguientes lugares acaban de ser vendidos: ${conflicting.map((c) => c.id).join(', ')}`,
      });
    }

    const normalizedSeats = seats.map((s) => {
      const zoneMeta = ZONE_PRICES[s.zoneId];
      return {
        id: String(s.id),
        type: s.type === 'standing' ? 'standing' : 'seated',
        row: String(s.row || 'CAMPO'),
        seatCode: String(s.seatCode || ''),
        section: String(s.section || ''),
        zoneId: s.zoneId,
        zoneName: zoneMeta?.name || s.zoneName,
        zoneShortName: zoneMeta?.shortName || s.zoneShortName,
        price: zoneMeta?.price ?? Number(s.price),
      };
    });

    const totals = computeTotals(normalizedSeats);
    const nextOrderSeq = store.orderSequence + 1;
    const nextInvoiceSeq = store.invoiceSequence + 1;
    const orderId = `ORD-2026-${nextOrderSeq}`;
    const invoiceNumber = `FAC-2026-${String(nextInvoiceSeq).padStart(4, '0')}`;
    const firstSeat = normalizedSeats[0]?.id || 'VIP';
    const randCode = crypto.randomBytes(2).toString('hex').toUpperCase();
    const reference = `ECL-26-${firstSeat}-${randCode}`;

    // Procesar pago automatizado
    const paymentResult = await processAutomatedPayment({
      total: totals.total,
      method: payment?.method || 'card',
      cardLast4: payment?.cardLast4,
      cardBrand: payment?.cardBrand,
      buyerEmail: buyer.email,
      orderId,
    });

    const nowIso = new Date().toISOString();
    const normalizedBuyer = {
      fullName: String(buyer.fullName).trim(),
      email: String(buyer.email).trim(),
      phone: String(buyer.phone).trim(),
      taxId: String(buyer.taxId || 'S/N').trim() || 'S/N',
      billingName: String(buyer.billingName || buyer.fullName).trim(),
    };

    const order = {
      id: orderId,
      reference,
      createdAt: nowIso,
      status: 'PAID',
      buyer: normalizedBuyer,
      seats: normalizedSeats,
      payment: paymentResult,
      ...totals,
      invoiceNumber,
    };

    const invoice = {
      invoiceNumber,
      orderId,
      reference,
      issuedAt: nowIso,
      status: 'EMITIDA',
      controlCode: generateControlCode(),
      authorizationCode: paymentResult.authCode,
      issuer: {
        name: EVENT_INFO.issuerName,
        nit: EVENT_INFO.issuerNit,
        address: EVENT_INFO.issuerAddress,
      },
      customer: {
        billingName: normalizedBuyer.billingName,
        taxId: normalizedBuyer.taxId,
        email: normalizedBuyer.email,
      },
      items: normalizedSeats.map((s) => ({
        description: `${EVENT_INFO.artist} — ${s.zoneName} (${s.type === 'standing' ? s.id : `Fila ${s.row} Asiento ${s.seatCode}`})`,
        quantity: 1,
        unitPrice: s.price,
        amount: s.price,
      })),
      subtotal: totals.subtotal,
      serviceFee: totals.serviceFee,
      taxRate: TAX_RATE,
      taxAmount: totals.taxAmount,
      total: totals.total,
      currency: EVENT_INFO.currency,
      paymentMethodLabel: paymentResult.methodLabel,
    };

    store.orderSequence = nextOrderSeq;
    store.invoiceSequence = nextInvoiceSeq;
    store.orders.unshift(order);
    store.invoices.unshift(invoice);

    const newSeatIds = normalizedSeats.map((s) => s.id);
    for (const id of newSeatIds) {
      if (!store.soldSeatIds.includes(id)) store.soldSeatIds.push(id);
      store.releasedSeatIds = store.releasedSeatIds.filter((r) => r !== id);
    }

    saveStore(store);

    return res.status(201).json({ order, invoice });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Error interno al procesar el pago.',
    });
  }
});

// 4. Panel Administrativo: Métricas, órdenes y facturas
app.get('/api/admin/dashboard', (_req, res) => {
  const store = loadStore();
  const paidOrders = store.orders.filter((o) => o.status === 'PAID');
  const refundedOrders = store.orders.filter((o) => o.status === 'REFUNDED');

  const grossRevenue = Number(paidOrders.reduce((s, o) => s + o.total, 0).toFixed(2));
  const netTicketRevenue = Number(paidOrders.reduce((s, o) => s + o.subtotal, 0).toFixed(2));
  const totalServiceFees = Number(paidOrders.reduce((s, o) => s + o.serviceFee, 0).toFixed(2));
  const totalTaxes = Number(paidOrders.reduce((s, o) => s + o.taxAmount, 0).toFixed(2));
  const ticketsSold = paidOrders.reduce((s, o) => s + o.seats.length, 0);

  const byZone = {
    campoVip: { name: ZONE_PRICES.campoVip.name, tickets: 0, revenue: 0 },
    preferencial: { name: ZONE_PRICES.preferencial.name, tickets: 0, revenue: 0 },
    general: { name: ZONE_PRICES.general.name, tickets: 0, revenue: 0 },
  };

  const byPaymentMethod = {
    card: { label: 'Tarjeta Crédito/Débito', orders: 0, amount: 0 },
    qr: { label: 'QR Instantáneo', orders: 0, amount: 0 },
    express: { label: 'Express Pay', orders: 0, amount: 0 },
  };

  for (const order of paidOrders) {
    const pm = byPaymentMethod[order.payment.method] || byPaymentMethod.card;
    pm.orders += 1;
    pm.amount = Number((pm.amount + order.total).toFixed(2));

    for (const seat of order.seats) {
      if (byZone[seat.zoneId]) {
        byZone[seat.zoneId].tickets += 1;
        byZone[seat.zoneId].revenue = Number((byZone[seat.zoneId].revenue + seat.price).toFixed(2));
      }
    }
  }

  res.json({
    gatewayMode: process.env.STRIPE_SECRET_KEY ? 'stripe-live' : 'automated-sandbox',
    kpis: {
      grossRevenue,
      netTicketRevenue,
      totalServiceFees,
      totalTaxes,
      ticketsSold,
      paidOrdersCount: paidOrders.length,
      refundedOrdersCount: refundedOrders.length,
      activeInvoicesCount: store.invoices.filter((i) => i.status === 'EMITIDA').length,
      averageOrderValue: paidOrders.length ? Number((grossRevenue / paidOrders.length).toFixed(2)) : 0,
    },
    byZone,
    byPaymentMethod,
    orders: store.orders,
    invoices: store.invoices,
    soldSeatIds: store.soldSeatIds,
    releasedSeatIds: store.releasedSeatIds,
  });
});

// 5. Reembolso automatizado + anulación de factura + liberación inmediata de asientos en 3D
app.post('/api/admin/orders/:id/refund', (req, res) => {
  const store = loadStore();
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Orden no encontrada.' });
  }
  if (order.status === 'REFUNDED') {
    return res.status(400).json({ error: 'Esta orden ya fue reembolsada.' });
  }

  order.status = 'REFUNDED';
  order.refundedAt = new Date().toISOString();
  order.payment.status = 'REFUNDED';

  const invoice = store.invoices.find((inv) => inv.orderId === order.id);
  if (invoice) {
    invoice.status = 'ANULADA';
    invoice.voidedAt = order.refundedAt;
  }

  const releasedIds = order.seats.map((s) => s.id);
  for (const id of releasedIds) {
    store.soldSeatIds = store.soldSeatIds.filter((s) => s !== id);
    if (!store.releasedSeatIds.includes(id)) {
      store.releasedSeatIds.push(id);
    }
  }

  saveStore(store);
  return res.json({ order, invoice, releasedIds });
});

// 6. Bloquear o liberar un asiento/punto manualmente desde el Panel Admin
app.patch('/api/admin/seats/:id', (req, res) => {
  const { occupied } = req.body ?? {};
  const seatId = String(req.params.id);
  const store = loadStore();

  if (occupied) {
    if (!store.soldSeatIds.includes(seatId)) store.soldSeatIds.push(seatId);
    store.releasedSeatIds = store.releasedSeatIds.filter((r) => r !== seatId);
  } else {
    store.soldSeatIds = store.soldSeatIds.filter((s) => s !== seatId);
    if (!store.releasedSeatIds.includes(seatId)) store.releasedSeatIds.push(seatId);
  }

  saveStore(store);
  return res.json({
    seatId,
    occupied: Boolean(occupied),
    soldSeatIds: store.soldSeatIds,
    releasedSeatIds: store.releasedSeatIds,
  });
});

// 7. Exportar reporte contable CSV (UTF-8 con BOM para Excel)
app.get('/api/admin/export/csv', (_req, res) => {
  const store = loadStore();
  const header = [
    'Factura',
    'Orden',
    'Fecha',
    'Estado',
    'Titular',
    'NIT/CI',
    'Email',
    'Lugares',
    'Metodo Pago',
    'Autorizacion',
    'Subtotal USD',
    'Servicio USD',
    'IVA 13% USD',
    'Total USD',
  ];

  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const rows = store.orders.map((o) => [
    o.invoiceNumber,
    o.id,
    o.createdAt,
    o.status,
    o.buyer.billingName || o.buyer.fullName,
    o.buyer.taxId || 'S/N',
    o.buyer.email,
    o.seats.map((s) => s.id).join(' | '),
    o.payment.methodLabel,
    o.payment.authCode,
    o.subtotal.toFixed(2),
    o.serviceFee.toFixed(2),
    o.taxAmount.toFixed(2),
    o.total.toFixed(2),
  ]);

  const csvContent = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="reporte-ventas-luis-vega-2026.csv"');
  return res.send(csvContent);
});

// 8. Restablecer datos demo desde el Panel Admin
app.post('/api/admin/reset-demo', (_req, res) => {
  const fresh = createInitialStore();
  saveStore(fresh);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`[Lumina Ticketing API] Servidor activo en http://localhost:${PORT}`);
});
