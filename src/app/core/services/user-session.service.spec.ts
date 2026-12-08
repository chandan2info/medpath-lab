import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { UserSessionService } from './user-session.service';
import { AuthTokenService } from './auth-token.service';
import { provideRouter } from '@angular/router';
import { bearerTokenInterceptor } from '../http/bearer-token.interceptor';

describe('UserSessionService backend authentication', () => {
  let http: HttpTestingController;
  let session: UserSessionService;
  let tokenStore: AuthTokenService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([bearerTokenInterceptor])), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(UserSessionService);
    tokenStore = TestBed.inject(AuthTokenService);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('authenticates against the API and loads the authoritative profile and permissions', async () => {
    const login = session.login('admin', 'secret');
    const loginRequest = http.expectOne('/api/v1/auth/login');
    expect(loginRequest.request.method).toBe('POST');
    expect(loginRequest.request.body).toEqual({ username: 'admin', password: 'secret' });
    loginRequest.flush({
      accessToken: 'short-lived-token', tokenType: 'Bearer', expiresInSeconds: 900,
      userId: 'u-1', username: 'admin', displayName: 'Lab Admin', role: 'ADMINISTRATOR',
    });

    const profileRequest = http.expectOne('/api/v1/auth/me');
    expect(profileRequest.request.headers.get('Authorization')).toBe('Bearer short-lived-token');
    profileRequest.flush({
      userId: 'u-1', username: 'admin', displayName: 'Lab Admin',
      role: 'ADMINISTRATOR', permissions: ['SETTINGS_MANAGE', 'STAFF_MANAGE'],
    });
    await Promise.resolve();
    const policyRequest = http.expectOne('/api/v1/system/settings/session-timeout/effective');
    policyRequest.flush({ enabled: true, idleTimeoutMinutes: 30, minimumMinutes: 5, maximumMinutes: 30 });
    await login;

    expect(session.isLoggedIn()).toBeTrue();
    expect(session.operator()?.name).toBe('Lab Admin');
    expect(session.hasPermission('SETTINGS_MANAGE')).toBeTrue();
    expect(session.hasPermission('PATIENT_REGISTER')).toBeFalse();
    expect(tokenStore.get()).toBe('short-lived-token');
  });


  it('restores an existing access token and profile after application reload', async () => {
    tokenStore.set('persisted-token');
    const restoring = session.ensureSession();
    const profileRequest = http.expectOne('/api/v1/auth/me');
    expect(profileRequest.request.headers.get('Authorization')).toBe('Bearer persisted-token');
    profileRequest.flush({
      userId: 'u-1', username: 'admin', displayName: 'Lab Admin',
      role: 'ADMINISTRATOR', permissions: ['SETTINGS_MANAGE'],
    });
    await Promise.resolve();
    const policyRequest = http.expectOne('/api/v1/system/settings/session-timeout/effective');
    policyRequest.flush({ enabled: true, idleTimeoutMinutes: 30, minimumMinutes: 5, maximumMinutes: 30 });
    await expectAsync(restoring).toBeResolvedTo(true);
    expect(session.isLoggedIn()).toBeTrue();
    expect(session.profile()?.role).toBe('ADMINISTRATOR');
  });

  it('does not create a session when the backend rejects the credentials', async () => {
    const login = session.login('admin', 'wrong');
    http.expectOne('/api/v1/auth/login').flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await expectAsync(login).toBeRejected();
    expect(session.isLoggedIn()).toBeFalse();
    expect(tokenStore.get()).toBeNull();
  });

  it('clears the active profile when the token is invalidated', async () => {
    const login = session.login('admin', 'secret');
    http.expectOne('/api/v1/auth/login').flush({
      accessToken: 'expired-token', tokenType: 'Bearer', expiresInSeconds: 1,
      userId: 'u-1', username: 'admin', displayName: 'Lab Admin', role: 'ADMINISTRATOR',
    });
    http.expectOne('/api/v1/auth/me').flush({
      userId: 'u-1', username: 'admin', displayName: 'Lab Admin',
      role: 'ADMINISTRATOR', permissions: ['SETTINGS_MANAGE'],
    });
    await Promise.resolve();
    const policyRequest = http.expectOne('/api/v1/system/settings/session-timeout/effective');
    policyRequest.flush({ enabled: true, idleTimeoutMinutes: 30, minimumMinutes: 5, maximumMinutes: 30 });
    await login;

    tokenStore.invalidate();
    TestBed.flushEffects();
    expect(session.isLoggedIn()).toBeFalse();
    expect(session.operator()).toBeNull();
    expect(session.hasPermission('SETTINGS_MANAGE')).toBeFalse();
  });
});
