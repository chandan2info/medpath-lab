import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface InvoiceDto {
  id: string;
  invoiceNumber: string;
  orderId: string;
  orderCode?: string;
  patientCode?: string;
  patientName?: string;
  currency: 'INR';
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
  status: 'unpaid' | 'partial' | 'paid' | 'void' | 'credited';
  version: number;
}

export interface CollectionPaymentPolicyDto {
  schemaVersion: number;
  method: 'PERCENTAGE' | 'SLAB' | 'FIXED';
  percentage: number;
  minimumFloorPaise: number;
  maximumCapPaise: number | null;
  fixedAmountPaise: number;
  slabs: Array<{ maxInvoicePaise: number; minimumPaymentPaise: number }>;
}

export interface PaymentRequestDto {
  amountPaise: number;
  method: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'credit' | 'gateway';
  providerReference?: string;
}

@Injectable({ providedIn: 'root' })
export class BillingApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  collectionPaymentPolicy(): Observable<ApiEnvelope<CollectionPaymentPolicyDto>> {
    return this.http.get<ApiEnvelope<CollectionPaymentPolicyDto>>(
      this.urls.endpoint('system/settings/collection-payment-policy'),
    );
  }

  invoices(cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<InvoiceDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<InvoiceDto>>>(this.urls.endpoint('billing/invoices'), { params });
  }

  get(invoiceId: string): Observable<ApiEnvelope<InvoiceDto>> {
    return this.http.get<ApiEnvelope<InvoiceDto>>(this.urls.endpoint(`billing/invoices/${encodeURIComponent(invoiceId)}`));
  }

  paymentHistory(invoiceId: string, cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<PaymentDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<PaymentDto>>>(
      this.urls.endpoint(`billing/invoices/${encodeURIComponent(invoiceId)}/payments`), { params },
    );
  }

  issueInvoice(orderId: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<InvoiceDto>> {
    return this.http.post<ApiEnvelope<InvoiceDto>>(this.urls.endpoint('billing/invoices'), { orderId }, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  recordPayment(invoiceId: string, payment: PaymentRequestDto, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<InvoiceDto>> {
    return this.http.post<ApiEnvelope<InvoiceDto>>(
      this.urls.endpoint(`billing/invoices/${encodeURIComponent(invoiceId)}/payments`), payment,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  reversePayment(paymentId: string, reason: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<InvoiceDto>> {
    return this.http.post<ApiEnvelope<InvoiceDto>>(this.urls.endpoint(`billing/payments/${encodeURIComponent(paymentId)}/reverse`), { reason }, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  payment(paymentId: string): Observable<ApiEnvelope<PaymentDto>> {
    return this.http.get<ApiEnvelope<PaymentDto>>(this.urls.endpoint(`billing/payments/${encodeURIComponent(paymentId)}`));
  }

  voidInvoice(invoiceId: string, reason: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<InvoiceDto>> {
    return this.http.post<ApiEnvelope<InvoiceDto>>(this.urls.endpoint(`billing/invoices/${encodeURIComponent(invoiceId)}/void`), { reason }, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }
}

export interface PaymentDto {
  id: string;
  paymentReference: string;
  amountPaise: number;
  currency: 'INR';
  method: PaymentRequestDto['method'];
  status: 'pending' | 'settled' | 'failed' | 'voided' | 'refunded';
  providerReference?: string;
  recordedAt: string;
}
