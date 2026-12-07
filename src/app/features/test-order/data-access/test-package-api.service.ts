import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope, CursorPage } from '../../../core/http/api-response.models';
import { ApiUrlService } from '../../../core/http/api-url.service';

export interface TestPackageDto {
  id: string;
  name: string;
  testIds: string[];
}

@Injectable({ providedIn: 'root' })
export class TestPackageApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  packages(): Observable<ApiEnvelope<CursorPage<TestPackageDto>>> {
    return this.http.get<ApiEnvelope<CursorPage<TestPackageDto>>>(this.urls.endpoint('test-catalog/packages'));
  }
}
