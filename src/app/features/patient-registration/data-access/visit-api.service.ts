import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';
import { IdempotencyKeyService } from '../../../core/http/idempotency-key.service';

export interface CreateVisitRequest {
  patientId: string;
  visitType: string;
  referringDoctor?: string;
  fastingStatus?: string;
  collectionMethod: string;
  clinicalNotes?: string;
  medications?: string;
  collectionAddress?: string;
  collectionDate?: string;
  collectionTime?: string;
  collectionInstructions?: string;
}

export interface VisitDto extends CreateVisitRequest {
  id: string;
  visitCode: string;
  status: 'registered' | 'ordered' | 'billed' | 'in-lab' | 'completed';
  createdAt: string;
  version: number;
}

@Injectable({ providedIn: 'root' })
export class VisitApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  private readonly idempotency = inject(IdempotencyKeyService);

  create(request: CreateVisitRequest, idempotencyKey = this.idempotency.create()): Observable<ApiEnvelope<VisitDto>> {
    return this.http.post<ApiEnvelope<VisitDto>>(this.urls.endpoint('visits'), request, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  all(): Observable<ApiEnvelope<{ items: VisitDto[]; nextCursor: string }>> {
    return this.http.get<ApiEnvelope<{ items: VisitDto[]; nextCursor: string }>>(this.urls.endpoint('visits/all'));
  }

  byPatient(patientId: string): Observable<ApiEnvelope<{ items: VisitDto[]; nextCursor: string }>> {
    const params = new HttpParams().set('patientId', patientId);
    return this.http.get<ApiEnvelope<{ items: VisitDto[]; nextCursor: string }>>(
      this.urls.endpoint('visits'), { params },
    );
  }
}
