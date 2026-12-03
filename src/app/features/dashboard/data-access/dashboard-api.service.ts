import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface DashboardSummaryDto {
  pendingSpecimens: number;
  resultsAwaitingReview: number;
  reportsReady: number;
}

export interface AlertDto {
  id: string;
  type: 'critical_result' | 'workflow';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  createdAt: string;
  resourceId: string;
  status: 'open' | 'acknowledged' | 'closed';
}

export interface SearchHitDto {
  id: string;
  type: 'patient' | 'order' | 'specimen' | 'report';
  label: string;
  sourceVersion?: number;
  route: string;
}

export interface NotificationDto {
  id: string;
  type: 'critical_result' | 'workflow';
  title: string;
  status: 'open' | 'acknowledged' | 'closed';
  resourceId: string;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class DashboardApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  summary(): Observable<ApiEnvelope<DashboardSummaryDto>> {
    return this.http.get<ApiEnvelope<DashboardSummaryDto>>(this.urls.endpoint('worklists/summary'));
  }

  alerts(cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<AlertDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<AlertDto>>>(this.urls.endpoint('alerts'), { params });
  }

  search(query: string, types: SearchHitDto['type'][] = [], cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<SearchHitDto>>> {
    let params = new HttpParams().set('query', query).set('limit', limit);
    if (types.length) params = params.set('types', types.join(','));
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<SearchHitDto>>>(this.urls.endpoint('search'), { params });
  }

  notifications(status?: NotificationDto['status'], cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<NotificationDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (status) params = params.set('status', status);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<NotificationDto>>>(this.urls.endpoint('notifications'), { params });
  }

  acknowledgeNotification(notificationId: string, note = '', idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<NotificationDto>> {
    return this.http.post<ApiEnvelope<NotificationDto>>(
      this.urls.endpoint(`notifications/${encodeURIComponent(notificationId)}/acknowledgements`), { note },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  acknowledgeAlert(alertId: string, note = '', idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<AlertDto>> {
    return this.http.post<ApiEnvelope<AlertDto>>(
      this.urls.endpoint(`alerts/${encodeURIComponent(alertId)}/acknowledgements`), { note },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }
}
