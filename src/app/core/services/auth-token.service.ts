import { Injectable } from '@angular/core';

/**
 * Keeps the short-lived API token in tab-scoped storage. This avoids persisting
 * bearer credentials across browser restarts; it is not a substitute for an
 * HttpOnly cookie or OS-backed desktop credential vault.
 */
const ACCESS_TOKEN_KEY = 'medpath.auth.accessToken';

@Injectable({ providedIn: 'root' })
export class AuthTokenService {
  get(): string | null {
    try { return sessionStorage.getItem(ACCESS_TOKEN_KEY); }
    catch { return null; }
  }

  set(token: string): void {
    try { sessionStorage.setItem(ACCESS_TOKEN_KEY, token); }
    catch { /* Storage may be unavailable in restricted browser contexts. */ }
  }

  clear(): void {
    try { sessionStorage.removeItem(ACCESS_TOKEN_KEY); }
    catch { /* Ignore unavailable storage. */ }
  }
}
