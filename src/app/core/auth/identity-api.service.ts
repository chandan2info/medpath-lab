import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiUrlService } from '../http/api-url.service';

export interface AuthResponse {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
  userId: string;
  username: string;
  displayName: string;
  role: string;
}

export interface SetupStatusResponse {
  setupRequired: boolean;
}

@Injectable({ providedIn: 'root' })
export class IdentityApiService {
  private readonly http = inject(HttpClient);
  private readonly urls = inject(ApiUrlService);

  setupStatus(): Observable<SetupStatusResponse> {
    return this.http.get<SetupStatusResponse>(this.urls.endpoint('auth/setup-status'));
  }

  setup(username: string, displayName: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(this.urls.endpoint('auth/setup'), { username, displayName, password });
  }

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(this.urls.endpoint('auth/login'), { username, password });
  }

  logout(): Observable<void> {
    return this.http.post<void>(this.urls.endpoint('auth/logout'), {});
  }
}
