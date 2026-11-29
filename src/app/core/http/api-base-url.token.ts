import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/** Single API Gateway base URL. Feature clients must not target services directly. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiUrl,
});
