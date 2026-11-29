import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface CatalogueTestDto {
  id: string;
  code: string;
  name: string;
  version: number;
  category: string;
  pricePaise: number;
  currency: 'INR';
  specimenType: string;
  containerType: string;
  effectiveFrom: string;
}

export interface CataloguePanelDto {
  id: string;
  name: string;
  testIds: string[];
  version: number;
}

@Injectable({ providedIn: 'root' })
export class CatalogueApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  tests(query = '', cursor?: string, limit = 50): Observable<ApiEnvelope<CursorPage<CatalogueTestDto>>> {
    let params = new HttpParams().set('query', query).set('active', 'true').set('limit', limit);
    if (cursor) params = params.set('cursor', cursor);
    return this.http.get<ApiEnvelope<CursorPage<CatalogueTestDto>>>(this.urls.endpoint('catalogue/tests'), { params });
  }

  panels(): Observable<ApiEnvelope<CataloguePanelDto[]>> {
    return this.http.get<ApiEnvelope<CataloguePanelDto[]>>(this.urls.endpoint('catalogue/panels'));
  }
}
