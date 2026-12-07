import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface AnalyticsSummaryDto {
  from: string;
  to: string;
  department: string;
  departments: string[];
  totalOrders: number;
  collectedSamples: number;
  processedSamples: number;
  reportsDelivered: number;
  paymentsReceivedPaise: number;
  outstandingDuesPaise: number;
  collectionRatePct: number;
  averageTatMinutes: number | null;
  criticalResultSets: number;
  trend: Array<{ label: string; samples: number; averageTatMinutes: number | null }>;
  statusBreakdown: Array<{ status: string; label: string; count: number }>;
  departmentTat: Array<{ department: string; samples: number; averageHours: number; targetHours: number }>;
  topTests: Array<{ testId: string; name: string; orderCount: number; revenuePaise: number }>;
  referringProviders: Array<{ name: string; referralCount: number; revenuePaise: number }>;
  alerts: Array<{ code: string; severity: string; title: string; description: string; count: number }>;
}

@Injectable({ providedIn: 'root' })
export class AnalyticsApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  summary(from: string, to: string, department = 'all'): Observable<ApiEnvelope<AnalyticsSummaryDto>> {
    const params = new HttpParams().set('from', from).set('to', to).set('department', department);
    return this.http.get<ApiEnvelope<AnalyticsSummaryDto>>(this.urls.endpoint('analytics/summary'), { params });
  }
}
