import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';
import { ResultValueDto } from '../../results/data-access/results-api.service';

export interface ReportDto {
  id: string;
  reportNumber: string;
  version: number;
  resultSetId: string;
  status: 'generated' | 'finalized' | 'superseded' | 'void';
  contentHash?: string;
  createdAt: string;
  sampleId?: string;
  patientId?: string;
  patientCode?: string;
  patientName?: string;
  dateOfBirth?: string;
  administrativeSex?: string;
  accessionNumber?: string;
  collectedAt?: string;
  orderId?: string;
  orderCode?: string;
  testIds?: string[];
  values?: Array<ResultValueDto>;
  reviewedBy?: string;
  specimenTypes?: string[];
  invoiceNumber?: string;
  invoiceTotalPaise?: number;
  invoicePaidPaise?: number;
  invoiceBalancePaise?: number;
  invoiceStatus?: 'unpaid' | 'partial' | 'paid' | 'void' | 'credited' | 'unknown';
}

@Injectable({ providedIn: 'root' })
export class ReportsApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  list(filters: { status?: ReportDto['status']; query?: string; cursor?: string; limit?: number } = {}): Observable<ApiEnvelope<CursorPage<ReportDto>>> {
    let params = new HttpParams().set('limit', filters.limit ?? 20);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.query) params = params.set('query', filters.query);
    if (filters.cursor) params = params.set('cursor', filters.cursor);
    return this.http.get<ApiEnvelope<CursorPage<ReportDto>>>(this.urls.endpoint('reports'), { params });
  }

  get(reportId: string): Observable<ApiEnvelope<ReportDto>> {
    return this.http.get<ApiEnvelope<ReportDto>>(this.urls.endpoint(`reports/${encodeURIComponent(reportId)}`));
  }

  getVersion(reportId: string, version: number): Observable<ApiEnvelope<ReportDto>> {
    return this.http.get<ApiEnvelope<ReportDto>>(
      this.urls.endpoint(`reports/${encodeURIComponent(reportId)}/versions/${version}`),
    );
  }

  generate(resultSetId: string, templateVersion: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<ReportDto>> {
    return this.http.post<ApiEnvelope<ReportDto>>(this.urls.endpoint('reports'), { resultSetId, templateVersion }, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  content(reportId: string, version: number): Observable<Blob> {
    return this.http.get(this.urls.endpoint(`reports/${encodeURIComponent(reportId)}/versions/${version}/content`), {
      responseType: 'blob',
    });
  }

  correct(reportId: string, reason: string, templateVersion: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<ReportDto>> {
    return this.http.post<ApiEnvelope<ReportDto>>(this.urls.endpoint(`reports/${encodeURIComponent(reportId)}/corrections`), {
      reason, templateVersion,
    }, { headers: { 'Idempotency-Key': idempotencyKey } });
  }

  recordDelivery(reportId: string, version: number, channel: 'portal' | 'email' | 'sms' | 'print', recipientRef?: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<{ deliveryId: string; status: string }>> {
    return this.http.post<ApiEnvelope<{ deliveryId: string; status: string }>>(
      this.urls.endpoint(`reports/${encodeURIComponent(reportId)}/versions/${version}/dispatch`),
      { channel, recipientRef }, { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }
}
