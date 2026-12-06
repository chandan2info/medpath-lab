import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface ResultValueDto {
  id?: string;
  analyteId: string;
  valueKind: 'numeric' | 'text' | 'boolean' | 'coded';
  valueNumeric?: number;
  valueText?: string;
  valueBoolean?: boolean;
  valueCode?: string;
  unit?: string;
  referenceText?: string;
  classification: 'low' | 'normal' | 'high' | 'critical_low' | 'critical_high' | 'unavailable' | 'not_applicable';
}

export interface ResultSetDto {
  id: string;
  specimenId: string;
  accessionNumber?: string;
  orderCode?: string;
  patientCode?: string;
  patientName?: string;
  revision: number;
  status: 'draft' | 'submitted' | 'approved' | 'returned' | 'superseded';
  version: number;
  values: ResultValueDto[];
  createdAt?: string;
  updatedAt?: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}


export interface CriticalNotificationDto {
  id: string; resultSetId: string; specimenId: string; criticalValues: string;
  recipient: string; channel: string; notes: string; confirmedAt: string; confirmedBy: string;
}
export interface SaveResultDraftRequestDto {
  values: ResultValueDto[];
}

@Injectable({ providedIn: 'root' })
export class ResultsApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  list(): Observable<ApiEnvelope<CursorPage<ResultSetDto>>> {
    return this.http.get<ApiEnvelope<CursorPage<ResultSetDto>>>(this.urls.endpoint('results'));
  }

  workspace(specimenId: string): Observable<ApiEnvelope<ResultSetDto>> {
    return this.http.get<ApiEnvelope<ResultSetDto>>(
      this.urls.endpoint(`results/workspaces/${encodeURIComponent(specimenId)}`),
    );
  }

  saveDraft(specimenId: string, request: SaveResultDraftRequestDto, expectedVersion?: number): Observable<ApiEnvelope<ResultSetDto>> {
    const headers = expectedVersion === undefined ? undefined : { 'If-Match': `"${expectedVersion}"` };
    return this.http.put<ApiEnvelope<ResultSetDto>>(
      this.urls.endpoint(`results/workspaces/${encodeURIComponent(specimenId)}/draft`), request,
      headers ? { headers } : {},
    );
  }
  submit(resultSetId: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<ResultSetDto>> {
    return this.http.post<ApiEnvelope<ResultSetDto>>(this.urls.endpoint(`results/${encodeURIComponent(resultSetId)}/submit`), {}, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  validationQueue(cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<ResultSetDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<ResultSetDto>>>(this.urls.endpoint('validation/queue'), { params });
  }

  review(resultSetId: string): Observable<ApiEnvelope<ResultSetDto>> {
    return this.http.get<ApiEnvelope<ResultSetDto>>(this.urls.endpoint(`validation/${encodeURIComponent(resultSetId)}/review`));
  }

  valueHistory(resultValueId: string, cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<ResultValueHistoryDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<ResultValueHistoryDto>>>(
      this.urls.endpoint(`results/values/${encodeURIComponent(resultValueId)}/history`), { params },
    );
  }

  decide(resultSetId: string, decision: 'approve' | 'return', note: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<ResultSetDto>> {
    return this.http.post<ApiEnvelope<ResultSetDto>>(
      this.urls.endpoint(`validation/${encodeURIComponent(resultSetId)}/${decision}`), { note },
      { headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey } },
    );
  }

  reopen(resultSetId: string, reason: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<ResultSetDto>> {
    return this.http.post<ApiEnvelope<ResultSetDto>>(this.urls.endpoint(`validation/${encodeURIComponent(resultSetId)}/reopen`), { reason }, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }


  confirmCriticalNotification(resultSetId: string, recipient: string, notes: string, confirmed: boolean, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<CriticalNotificationDto>> {
    return this.http.post<ApiEnvelope<CriticalNotificationDto>>(
      this.urls.endpoint(`results/${encodeURIComponent(resultSetId)}/critical-notifications`),
      { recipient, notes, confirmed }, { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  criticalValues(resultSetId: string): Observable<ApiEnvelope<{ values: ResultValueDto[]; notificationState: string }>> {
    return this.http.get<ApiEnvelope<{ values: ResultValueDto[]; notificationState: string }>>(
      this.urls.endpoint(`results/${encodeURIComponent(resultSetId)}/critical-values`),
    );
  }
}

export interface ResultValueHistoryDto {
  resultSetId: string;
  revision: number;
  value: ResultValueDto;
  changedAt: string;
  changedBy: string;
  reason?: string;
}
