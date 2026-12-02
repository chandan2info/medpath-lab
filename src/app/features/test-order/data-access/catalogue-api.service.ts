import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface CatalogueTestDto {
  id: string;
  name: string;
  category: string;
  pricePaise: number;
  tatHours: number;
  tubeType: string;
  sampleType: string;
  preparation: string;
  active: boolean;
}
@Injectable({ providedIn: 'root' })
export class CatalogueApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);
  tests(query = '', cursor?: string, limit = 50): Observable<ApiEnvelope<CursorPage<CatalogueTestDto>>> {
    let params = new HttpParams().set('query', query).set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<CatalogueTestDto>>>(this.urls.endpoint('test-catalog'), { params });
  }
}
