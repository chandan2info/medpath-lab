import { inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { UserSessionService } from '../services/user-session.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const token = inject(UserSessionService).accessToken();
  if (!token || !request.url.includes('/api/v1/')) return next(request);
  return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
};
