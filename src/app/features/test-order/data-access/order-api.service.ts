import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface OrderUsageDto {
  testId: string;
  orderCount: number;
  coOrderedTestIds: string[];
}

export interface BackendOrderDto {
  id: string;
  orderCode: string;
  visitId: string;
  patientId: string;
  testIds: string[];
  priority: 'routine' | 'urgent' | 'stat';
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  status: string;
  createdAt: string;
  version: number;
  visitCode?: string;
  patientCode?: string;
  patientName?: string;
}

export interface OrderItemRequestDto {
  testId: string;
  testVersion: number;
  priority: 'routine' | 'urgent' | 'stat';
}

export interface OrderRequestDto {
  visitId: string;
  items: OrderItemRequestDto[];
  notes?: string;
}

export interface CreateVisitRequestDto {
  patientId: string;
  visitType: 'walk_in' | 'appointment' | 'home_visit' | 'referral';
  referringProvider?: string;
}

export interface VisitDto {
  id: string;
  visitNumber: string;
  patientId: string;
  status: 'open' | 'in_progress' | 'completed' | 'cancelled';
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  visitId: string;
  status: 'draft' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
  version: number;
  items: Array<{ id: string; testId: string; testName: string; pricePaise: number; status: string }>;
}

@Injectable({ providedIn: 'root' })
export class OrderApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  placed(): Observable<ApiEnvelope<CursorPage<BackendOrderDto>>> {
    return this.http.get<ApiEnvelope<CursorPage<BackendOrderDto>>>(this.urls.endpoint('orders/placed'));
  }

  usage(): Observable<ApiEnvelope<CursorPage<OrderUsageDto>>> {
    return this.http.get<ApiEnvelope<CursorPage<OrderUsageDto>>>(this.urls.endpoint('orders/usage'));
  }

  byVisit(visitId: string): Observable<ApiEnvelope<CursorPage<BackendOrderDto>>> {
    return this.http.get<ApiEnvelope<CursorPage<BackendOrderDto>>>(this.urls.endpoint('orders'), {
      params: { visitId },
    });
  }

  createForVisit(request: { visitId: string; testIds: string[]; priority: 'routine' | 'urgent' | 'stat'; discountPaise: number }, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.post<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint('orders'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  createVisit(request: CreateVisitRequestDto, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<VisitDto>> {
    return this.http.post<ApiEnvelope<VisitDto>>(this.urls.endpoint('visits'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  createDraft(request: { visitId: string; testIds: string[]; priority: 'routine' | 'urgent' | 'stat'; discountPaise: number }, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.post<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint('orders/drafts'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  get(orderId: string): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.get<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint(`orders/${encodeURIComponent(orderId)}`));
  }

  updateDraft(orderId: string, request: { visitId: string; testIds: string[]; priority: 'routine' | 'urgent' | 'stat'; discountPaise: number }, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.patch<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint(`orders/${encodeURIComponent(orderId)}`), request, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  review(orderId: string): Observable<ApiEnvelope<{ order: BackendOrderDto; alerts: Array<{ code: string; severity: 'action' | 'warning' | 'info'; message: string; blocking: boolean }> }>> {
    return this.http.get<ApiEnvelope<{ order: BackendOrderDto; alerts: Array<{ code: string; severity: 'action' | 'warning' | 'info'; message: string; blocking: boolean }> }>>(
      this.urls.endpoint(`orders/${encodeURIComponent(orderId)}/review`),
    );
  }

  deleteDraft(orderId: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<{ id: string; deleted: true }>> {
    return this.http.delete<ApiEnvelope<{ id: string; deleted: true }>>(this.urls.endpoint(`orders/${encodeURIComponent(orderId)}`), {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  confirm(orderId: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.post<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint(`orders/${encodeURIComponent(orderId)}/confirm`), {}, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  cancel(orderId: string, reason: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<BackendOrderDto>> {
    return this.http.post<ApiEnvelope<BackendOrderDto>>(this.urls.endpoint(`orders/${encodeURIComponent(orderId)}/cancel`), { reason }, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

}
