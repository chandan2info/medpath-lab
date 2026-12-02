import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthTokenService } from '../services/auth-token.service';

export const bearerTokenInterceptor: HttpInterceptorFn = (request, next) => {
  const token = inject(AuthTokenService).get();
  const apiBase = new URL(environment.apiUrl, typeof location !== 'undefined' ? location.origin : 'http://localhost');
  const requestUrl = new URL(request.url, apiBase);
  const isApiRequest = requestUrl.origin === apiBase.origin && requestUrl.pathname.startsWith(apiBase.pathname);

  if (!token || !isApiRequest || request.headers.has('Authorization')) return next(request);
  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
};
