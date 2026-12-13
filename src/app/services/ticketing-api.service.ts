import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  AdminDashboardResponse,
  BuyerDetails,
  InvoiceRecord,
  OrderRecord,
  PaymentMethod,
  SeatItem,
} from '../models/concert.models';

export interface CheckoutApiRequest {
  buyer: BuyerDetails;
  seats: SeatItem[];
  payment: {
    method: PaymentMethod;
    cardLast4?: string;
    cardBrand?: string;
  };
}

export interface CheckoutApiResponse {
  order: OrderRecord;
  invoice: InvoiceRecord;
}

export interface SeatStatusResponse {
  soldSeatIds: string[];
  releasedSeatIds: string[];
  ordersCount: number;
}

@Injectable({ providedIn: 'root' })
export class TicketingApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api';

  getSeatStatus(): Promise<SeatStatusResponse> {
    return firstValueFrom(this.http.get<SeatStatusResponse>(`${this.baseUrl}/seats/status`));
  }

  checkout(payload: CheckoutApiRequest): Promise<CheckoutApiResponse> {
    return firstValueFrom(
      this.http.post<CheckoutApiResponse>(`${this.baseUrl}/payments/checkout`, payload)
    );
  }

  getAdminDashboard(): Promise<AdminDashboardResponse> {
    return firstValueFrom(
      this.http.get<AdminDashboardResponse>(`${this.baseUrl}/admin/dashboard`)
    );
  }

  refundOrder(
    orderId: string
  ): Promise<{ order: OrderRecord; invoice?: InvoiceRecord; releasedIds: string[] }> {
    return firstValueFrom(
      this.http.post<{ order: OrderRecord; invoice?: InvoiceRecord; releasedIds: string[] }>(
        `${this.baseUrl}/admin/orders/${encodeURIComponent(orderId)}/refund`,
        {}
      )
    );
  }

  setSeatOccupancy(
    seatId: string,
    occupied: boolean
  ): Promise<{ seatId: string; occupied: boolean; soldSeatIds: string[]; releasedSeatIds: string[] }> {
    return firstValueFrom(
      this.http.patch<{
        seatId: string;
        occupied: boolean;
        soldSeatIds: string[];
        releasedSeatIds: string[];
      }>(`${this.baseUrl}/admin/seats/${encodeURIComponent(seatId)}`, { occupied })
    );
  }

  resetDemo(): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.post<{ ok: boolean }>(`${this.baseUrl}/admin/reset-demo`, {}));
  }

  getCsvExportUrl(): string {
    return `${this.baseUrl}/admin/export/csv`;
  }
}
