import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface PatientDto {
  id: string;
  patientCode: string;
  givenName: string;
  familyName: string;
  dateOfBirth?: string;
  administrativeSex?: 'female' | 'male' | 'other' | 'unknown';
  mobile?: string;
  email?: string;
  bloodGroup?: string;
  address?: string;
  version: number;
}

export interface PatientSearchQuery {
  query: string;
  cursor?: string;
  limit?: number;
}

export interface CreatePatientRequest {
  givenName: string;
  familyName: string;
  dateOfBirth?: string;
  administrativeSex?: PatientDto['administrativeSex'];
  mobile?: string;
  email?: string;
  bloodGroup?: string;
  address?: string;
}

@Injectable({ providedIn: 'root' })
export class PatientApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  search(query: PatientSearchQuery): Observable<ApiEnvelope<CursorPage<PatientDto>>> {
    let params = new HttpParams().set('query', query.query).set('limit', query.limit ?? 20);
    if (query.cursor) params = params.set('cursor', query.cursor);
    return this.http.get<ApiEnvelope<CursorPage<PatientDto>>>(this.urls.endpoint('patients'), { params });
  }

  duplicateCandidates(details: { givenName: string; familyName: string; dateOfBirth: string; administrativeSex?: string; excludePatientId?: string }): Observable<ApiEnvelope<PatientDto[]>> {
    let params = new HttpParams()
      .set('givenName', details.givenName)
      .set('familyName', details.familyName)
      .set('dateOfBirth', details.dateOfBirth)
      .set('administrativeSex', details.administrativeSex ?? '');
    if (details.excludePatientId) params = params.set('excludePatientId', details.excludePatientId);
    return this.http.get<ApiEnvelope<PatientDto[]>>(this.urls.endpoint('patients/duplicate-candidates'), { params });
  }

  get(patientId: string): Observable<ApiEnvelope<PatientDto>> {
    return this.http.get<ApiEnvelope<PatientDto>>(this.urls.endpoint(`patients/${encodeURIComponent(patientId)}`));
  }

  create(request: CreatePatientRequest, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<PatientDto>> {
    return this.http.post<ApiEnvelope<PatientDto>>(this.urls.endpoint('patients'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  update(patientId: string, request: Partial<CreatePatientRequest>, version: number): Observable<ApiEnvelope<PatientDto>> {
    return this.http.patch<ApiEnvelope<PatientDto>>(this.urls.endpoint(`patients/${encodeURIComponent(patientId)}`), request, {
      headers: { 'If-Match': `"${version}"` },
    });
  }

  history(patientId: string, cursor?: string, limit = 20): Observable<ApiEnvelope<CursorPage<PatientTimelineItemDto>>> {
    let params = new HttpParams().set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<PatientTimelineItemDto>>>(
      this.urls.endpoint(`patients/${encodeURIComponent(patientId)}/history`), { params },
    );
  }

  exportHistory(patientId: string, filters: { from?: string; to?: string; format?: 'csv' | 'pdf' } = {}, idempotencyKey = this.idempotency.create()): Observable<Blob> {
    let params = new HttpParams().set('format', filters.format ?? 'csv');
    if (filters.from) params = params.set('from', filters.from);
    if (filters.to) params = params.set('to', filters.to);
    return this.http.post(this.urls.endpoint(`patients/${encodeURIComponent(patientId)}/history/exports`), {}, {
      params, responseType: 'blob', headers: { 'Idempotency-Key': idempotencyKey },
    });
  }


  deactivate(patientId: string, reason: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<PatientDto>> {
    return this.http.post<ApiEnvelope<PatientDto>>(
      this.urls.endpoint(`patients/${encodeURIComponent(patientId)}/deactivate`), { reason },
      { headers: { 'Idempotency-Key': idempotencyKey } },
    );
  }

  merge(sourcePatientId: string, targetPatientId: string, reason: string, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<PatientDto>> {
    return this.http.post<ApiEnvelope<PatientDto>>(this.urls.endpoint('patients/merge'), {
      sourcePatientId, targetPatientId, reason,
    }, { headers: { 'Idempotency-Key': idempotencyKey } });
  }
}

export interface PatientTimelineItemDto {
  id: string;
  type: 'visit' | 'order' | 'invoice' | 'specimen' | 'result' | 'report';
  occurredAt: string;
  sourceId: string;
  summary: string;
}
