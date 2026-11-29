import { HttpInterceptorFn } from '@angular/common/http';

export const correlationIdInterceptor: HttpInterceptorFn = (request, next) => {
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `mp-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return next(request.clone({ setHeaders: { 'X-Correlation-ID': id } }));
};
