export type ZoneId = 'campoVip' | 'preferencial' | 'general';
export type SeatType = 'standing' | 'seated';
export type CameraMode = 'overview' | 'stage' | 'seat';
export type PaymentMethod = 'card' | 'qr' | 'express';

export interface ZoneConfig {
  id: ZoneId;
  type: SeatType;
  name: string;
  shortName: string;
  rows?: string[];
  price: number;
  color: string;
  accentHex: string;
  dotColor: string;
  description: string;
}

export interface ConcertConfig {
  artist: string;
  tour: string;
  date: string;
  time: string;
  doorsOpen: string;
  venue: string;
  city: string;
  currency: string;
  currencySymbol: string;
  stageVideoUrl: string;
  stageYoutubeId: string;
  enableTicketing: boolean;
  zones: Record<ZoneId, ZoneConfig>;
}

export interface SeatItem {
  index: number;
  id: string;
  type: SeatType;
  row: string;
  rowIndex: number;
  number: number;
  seatCode: string;
  section: string;
  wingId?: 'left' | 'center' | 'right';
  zoneId: ZoneId;
  zoneName: string;
  zoneShortName: string;
  price: number;
  baseColor: string;
  position: [number, number, number];
  eyePosition: [number, number, number];
  rotY: number;
  occupied: boolean;
}

export interface HoveredTooltipState {
  seat: SeatItem;
  screenX: number;
  screenY: number;
}

export interface BuyerDetails {
  fullName: string;
  email: string;
  phone: string;
  taxId?: string;
  billingName?: string;
}

export interface PaymentRecord {
  id: string;
  method: PaymentMethod;
  methodLabel: string;
  gateway: string;
  authCode: string;
  status: 'CAPTURED' | 'REFUNDED';
  paidAt: string;
}

export interface InvoiceItemLine {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceRecord {
  invoiceNumber: string;
  orderId: string;
  reference: string;
  issuedAt: string;
  status: 'EMITIDA' | 'ANULADA';
  voidedAt?: string;
  controlCode: string;
  authorizationCode: string;
  issuer: {
    name: string;
    nit: string;
    address: string;
  };
  customer: {
    billingName: string;
    taxId: string;
    email: string;
  };
  items: InvoiceItemLine[];
  subtotal: number;
  serviceFee: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  currency: string;
  paymentMethodLabel: string;
}

export interface OrderRecord {
  id: string;
  reference: string;
  createdAt: string;
  refundedAt?: string;
  status: 'PAID' | 'REFUNDED';
  buyer: BuyerDetails;
  seats: Array<{
    id: string;
    type: SeatType;
    row: string;
    seatCode: string;
    section: string;
    zoneId: ZoneId;
    zoneName: string;
    zoneShortName: string;
    price: number;
  }>;
  payment: PaymentRecord;
  subtotal: number;
  serviceFee: number;
  taxAmount: number;
  total: number;
  invoiceNumber: string;
}

export interface BookingRecord {
  orderId: string;
  reference: string;
  buyer: BuyerDetails;
  seats: SeatItem[];
  subtotal: number;
  serviceFee: number;
  taxAmount: number;
  total: number;
  payment: PaymentRecord;
  invoice: InvoiceRecord;
  createdAt: string;
}

export interface AdminDashboardResponse {
  gatewayMode: 'stripe-live' | 'automated-sandbox';
  kpis: {
    grossRevenue: number;
    netTicketRevenue: number;
    totalServiceFees: number;
    totalTaxes: number;
    ticketsSold: number;
    paidOrdersCount: number;
    refundedOrdersCount: number;
    activeInvoicesCount: number;
    averageOrderValue: number;
  };
  byZone: Record<ZoneId, { name: string; tickets: number; revenue: number }>;
  byPaymentMethod: Record<PaymentMethod, { label: string; orders: number; amount: number }>;
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  soldSeatIds: string[];
  releasedSeatIds: string[];
}

export interface GrandstandWing {
  id: 'left' | 'center' | 'right';
  label: string;
  shortLabel: string;
  startDeg: number;
  endDeg: number;
}

export interface GrandstandTierSpec {
  row: string;
  rowIndex: number;
  radius: number;
  elevation: number;
  zone: ZoneConfig;
}
