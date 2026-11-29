import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface AnalyticsSummaryDto {
  from: string;
  to: string;
  totalOrders: number;
  totalRevenuePaise: number;
  averageTatMinutes: number | null;
  tests: Array<{ testId: string; name: string; orderCount: number; revenuePaise: number }>;
  referringProviders: Array<{ name: string; referralCount: number; revenuePaise: number }>;
}

@Injectable({ providedIn: 'root' })
export class AnalyticsApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  summary(from: string, to: string, groupBy = 'day'): Observable<ApiEnvelope<AnalyticsSummaryDto>> {
    const params = new HttpParams().set('from', from).set('to', to).set('groupBy', groupBy);
    return this.http.get<ApiEnvelope<AnalyticsSummaryDto>>(this.urls.endpoint('analytics/summary'), { params });
  }
}
