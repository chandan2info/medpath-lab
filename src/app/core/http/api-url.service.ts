import { Inject, Injectable } from '@angular/core';
import { API_BASE_URL } from './api-base-url.token';

@Injectable({ providedIn: 'root' })
export class ApiUrlService {
  constructor(@Inject(API_BASE_URL) private readonly baseUrl: string) {}

  endpoint(path: string): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    const suffix = path.replace(/^\/+/, '');
    return `${base}/${suffix}`;
  }
}
