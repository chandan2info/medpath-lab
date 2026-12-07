import { TestBed } from '@angular/core/testing';
import { AuthTokenService } from './auth-token.service';

describe('AuthTokenService', () => {
  let service: AuthTokenService;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(AuthTokenService);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('persists the access token across application reloads', () => {
    service.set('persistent-access-token');
    expect(localStorage.getItem('medpath.auth.accessToken')).toBe('persistent-access-token');
    expect(service.get()).toBe('persistent-access-token');
  });

  it('migrates an existing tab-scoped token to persistent storage', () => {
    sessionStorage.setItem('medpath.auth.accessToken', 'legacy-access-token');
    expect(service.get()).toBe('legacy-access-token');
    expect(localStorage.getItem('medpath.auth.accessToken')).toBe('legacy-access-token');
    expect(sessionStorage.getItem('medpath.auth.accessToken')).toBeNull();
  });

  it('clears persistent and legacy tokens and emits a session-ended event', () => {
    service.set('access-token');
    let ended = false;
    service.sessionCleared$.subscribe(() => ended = true);
    service.clear();
    expect(localStorage.getItem('medpath.auth.accessToken')).toBeNull();
    expect(sessionStorage.getItem('medpath.auth.accessToken')).toBeNull();
    expect(ended).toBeTrue();
  });
});
