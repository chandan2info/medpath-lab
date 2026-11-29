import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../http/api-response.models';
import { ApiUrlService } from '../http/api-url.service';

export interface SessionDto {
  accessToken: string;
  expiresAt: string;
  operator: { id: string; displayName: string; capabilities: string[] };
}

@Injectable({ providedIn: 'root' })
export class IdentityApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  createSession(username: string, password: string): Observable<ApiEnvelope<SessionDto>> {
    return this.http.post<ApiEnvelope<SessionDto>>(this.urls.endpoint('auth/sessions'), { username, password });
  }

  refreshSession(): Observable<ApiEnvelope<SessionDto>> {
    return this.http.post<ApiEnvelope<SessionDto>>(this.urls.endpoint('auth/sessions/refresh'), {});
  }

  revokeSession(): Observable<ApiEnvelope<{ revoked: true }>> {
    return this.http.delete<ApiEnvelope<{ revoked: true }>>(this.urls.endpoint('auth/sessions/current'));
  }

  requestPasswordReset(usernameOrEmail: string): Observable<ApiEnvelope<{ accepted: true }>> {
    return this.http.post<ApiEnvelope<{ accepted: true }>>(this.urls.endpoint('auth/password-reset-requests'), { usernameOrEmail });
  }
}
