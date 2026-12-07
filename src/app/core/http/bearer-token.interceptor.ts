import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthTokenService } from '../services/auth-token.service';

export const bearerTokenInterceptor: HttpInterceptorFn = (request, next) => {
  const tokenStore = inject(AuthTokenService);
  const router = inject(Router);
  const token = tokenStore.get();
  const apiBase = new URL(environment.apiUrl, typeof location !== 'undefined' ? location.origin : 'http://localhost');
  const requestUrl = new URL(request.url, apiBase);
  const isApiRequest = requestUrl.origin === apiBase.origin && requestUrl.pathname.startsWith(apiBase.pathname);
  const apiRelativePath = requestUrl.pathname.slice(apiBase.pathname.length).replace(/^\/+/, '');
  // Public authentication endpoints must never inherit an expired bearer token.
  // Otherwise the first login attempt can be rejected by the security filter,
  // clear the stale token, and only the second attempt succeeds.
  const isPublicAuthEndpoint = /^auth\/(?:login|setup|setup-status)$/.test(apiRelativePath);
  const outgoing = token && isApiRequest && !isPublicAuthEndpoint && !request.headers.has('Authorization')
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(outgoing).pipe(catchError(error => {
    if (error instanceof HttpErrorResponse && error.status === 401 && isApiRequest && !isPublicAuthEndpoint && token && tokenStore.get() === token) {
      tokenStore.invalidate();
      void router.navigateByUrl('/lis-home');
    }
    return throwError(() => error);
  }));
};
