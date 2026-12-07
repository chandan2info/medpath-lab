import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { bearerTokenInterceptor } from './bearer-token.interceptor';
import { AuthTokenService } from '../services/auth-token.service';
import { environment } from '../../../environments/environment';

describe('bearerTokenInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let tokens: AuthTokenService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([bearerTokenInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(AuthTokenService);
    tokens.set('expired-token');
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('does not attach a stale bearer token to the login endpoint', () => {
    http.post(`${environment.apiUrl}/auth/login`, { username: 'admin', password: 'secret' }).subscribe({ error: () => undefined });
    const request = httpTesting.expectOne(`${environment.apiUrl}/auth/login`);
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({ detail: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });
    expect(tokens.get()).toBe('expired-token');
    expect(tokens.invalidated()).toBeFalse();
  });

  it('does not attach a stale bearer token to setup status', () => {
    http.get(`${environment.apiUrl}/auth/setup-status`).subscribe();
    const request = httpTesting.expectOne(`${environment.apiUrl}/auth/setup-status`);
    expect(request.request.headers.has('Authorization')).toBeFalse();
    request.flush({ setupRequired: false });
  });

  it('does not clear a newer login token when an older in-flight request returns 401', () => {
    http.get(`${environment.apiUrl}/alerts?limit=50`).subscribe({ error: () => undefined });
    const staleRequest = httpTesting.expectOne(`${environment.apiUrl}/alerts?limit=50`);
    expect(staleRequest.request.headers.get('Authorization')).toBe('Bearer expired-token');

    // A successful login replaces the token while the old dashboard request is still in flight.
    tokens.set('fresh-login-token');
    staleRequest.flush({ detail: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(tokens.get()).toBe('fresh-login-token');
    expect(tokens.invalidated()).toBeFalse();
  });

  it('continues attaching the bearer token to protected endpoints', () => {
    http.get(`${environment.apiUrl}/auth/me`).subscribe();
    const request = httpTesting.expectOne(`${environment.apiUrl}/auth/me`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer expired-token');
    request.flush({ userId: '1', username: 'admin', displayName: 'Admin', role: 'ADMINISTRATOR', permissions: [] });
  });
});
