import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface PatientHistoryPatientDto {
  id: string; patientCode: string; givenName: string; familyName: string;
  dateOfBirth?: string; administrativeSex?: string; mobile?: string;
  bloodGroup?: string; email?: string; address?: string;
}
export interface PatientHistoryVisitDto {
  id: string; visitCode: string; patientId: string; visitType: string;
  referringDoctor?: string; fastingStatus?: string; createdAt: string;
}
export interface PatientHistoryOrderDto {
  order: { id: string; orderCode: string; visitId: string; patientId: string; testIds: string[]; priority: string; totalPaise: number; status: string; createdAt: string };
  invoice?: { id: string; invoiceNumber: string; totalPaise: number; paidPaise: number; balancePaise: number; status: string } | null;
  payments: Array<{ id: string; paymentReference?: string; amountPaise: number; method: string; recordedAt: string }>;
  specimens: Array<{ id: string; accessionNumber: string; patientId: string; patientName: string; orderId: string; testIds: string[]; priority: string; status: string; collectedAt: string; fastingStatus?: string; specimenGroups: Array<{ specimenType: string; containerType: string; testIds: string[] }> }>;
  results: Array<{ id: string; specimenId: string; revision: number; status: string; version: number; values: Array<{ analyteId: string; valueKind: string; valueNumeric?: number; valueText?: string; valueBoolean?: boolean; valueCode?: string; unit?: string; referenceText?: string; classification?: string }>; updatedAt: string; reviewedBy?: string }>;
  reports: Array<{ id: string; reportNumber: string; version: number; resultSetId: string; status: string; createdAt: string }>;
}
export interface PatientHistoryResponseDto {
  patient: PatientHistoryPatientDto;
  visits: PatientHistoryVisitDto[];
  orders: PatientHistoryOrderDto[];
}

@Injectable({ providedIn: 'root' })
export class PatientHistoryApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  get(patientId: string): Observable<ApiEnvelope<PatientHistoryResponseDto>> {
    return this.http.get<ApiEnvelope<PatientHistoryResponseDto>>(
      this.urls.endpoint(`patients/${encodeURIComponent(patientId)}/history`),
    );
  }
}
