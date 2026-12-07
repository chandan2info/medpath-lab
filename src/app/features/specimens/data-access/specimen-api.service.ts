import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export type SpecimenStatus = 'collected' | 'received' | 'processing' | 'results_entered' | 'awaiting_validation' | 'correction_required' | 'validated' | 'report_generated' | 'dispatched' | 'rejected' | 'cancelled';

export interface SpecimenDto {
  id: string;
  accessionNumber: string;
  barcode: string;
  orderId: string;
  orderCode?: string;
  status: SpecimenStatus;
  version: number;
  patientId?: string;
  patientCode?: string;
  patientName?: string;
  testIds?: string[];
  priority?: 'routine' | 'urgent' | 'stat';
  collectedAt?: string;
  statusChangedAt?: string;
  collector?: string;
  fastingStatus?: string;
  collectionSite?: string;
  notes?: string;
  checklist?: string[];
  specimenGroups?: Array<{ specimenType: string; containerType: string; testIds: string[] }>;
}

export interface CollectionRequestDto {
  orderId: string;
  collectedAt: string;
  checklist: Array<{ item: string; completed: boolean }>;
  notes?: string;
  collectorName?: string;
  fastingStatus?: string;
  collectionSite?: string;
}

export interface SpecimenLabelDto { barcode: string; labelVersion: number; fields: Record<string, string>; }

export interface CollectionPlanDto {
  orderId: string;
  requirements: Array<{ orderItemId: string; specimenType: string; containerType: string; checklist: string[] }>;
}

@Injectable({ providedIn: 'root' })
export class SpecimenApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  queue(filters: { status?: SpecimenStatus; priority?: 'routine' | 'urgent' | 'stat'; query?: string; cursor?: string; limit?: number } = {}): Observable<ApiEnvelope<CursorPage<SpecimenDto>>> {
    let params = new HttpParams().set('limit', filters.limit ?? 30);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.priority) params = params.set('priority', filters.priority);
    if (filters.query) params = params.set('query', filters.query);
    if (filters.cursor) params = params.set('cursor', filters.cursor);
    return this.http.get<ApiEnvelope<CursorPage<SpecimenDto>>>(this.urls.endpoint('samples/queue'), { params });
  }

  get(sampleId: string): Observable<ApiEnvelope<SpecimenDto>> {
    return this.http.get<ApiEnvelope<SpecimenDto>>(this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}`));
  }

  collectionPlan(orderId: string): Observable<ApiEnvelope<CollectionPlanDto>> {
    return this.http.get<ApiEnvelope<CollectionPlanDto>>(
      this.urls.endpoint(`orders/${encodeURIComponent(orderId)}/collection-plan`),
    );
  }

  collect(request: CollectionRequestDto, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<SpecimenDto[]>> {
    return this.http.post<ApiEnvelope<SpecimenDto[]>>(this.urls.endpoint('samples/collections'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  transition(sampleId: string, action: 'receive' | 'start-processing' | 'results-entered', version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<SpecimenDto>> {
    return this.http.post<ApiEnvelope<SpecimenDto>>(this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/${action}`), {}, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  reject(sampleId: string, reason: string, version: number, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<SpecimenDto>> {
    return this.http.post<ApiEnvelope<SpecimenDto>>(this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/reject`), { reason }, {
      headers: { 'If-Match': `"${version}"`, 'Idempotency-Key': idempotencyKey },
    });
  }

  recollect(sampleId: string, reason: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<SpecimenDto>> {
    return this.http.post<ApiEnvelope<SpecimenDto>>(
      this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/recollect`), { reason },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  events(sampleId: string, cursor?: string, limit = 50): Observable<ApiEnvelope<CursorPage<{ id: string; type: string; occurredAt: string; actorId?: string; reason?: string }>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<{ id: string; type: string; occurredAt: string; actorId?: string; reason?: string }>>>(
      this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/events`), { params },
    );
  }

  labels(sampleId: string): Observable<ApiEnvelope<SpecimenLabelDto>> {
    return this.http.get<ApiEnvelope<SpecimenLabelDto>>(
      this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/labels`),
    );
  }

  reprintLabel(sampleId: string, labelVersion: number, reason: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<SpecimenLabelDto>> {
    return this.http.post<ApiEnvelope<SpecimenLabelDto>>(
      this.urls.endpoint(`samples/${encodeURIComponent(sampleId)}/labels/reprints`), { labelVersion, reason },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }
}
