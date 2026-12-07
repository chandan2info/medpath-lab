import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, finalize } from 'rxjs';
import { HttpLoadingService } from './http-loading.service';

function resolveLoadingMessage(request: HttpRequest<unknown>): string {
  const method = request.method.toUpperCase();
  const url = request.url.toLowerCase();
  const writing = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  if (/\/auth\/(login|refresh)/.test(url)) return 'Securely signing you in…';
  if (/\/patients\/duplicate-candidates/.test(url)) return 'Checking for matching patient records…';
  if (/\/patients\/[^/?]+\/history/.test(url)) return 'Loading patient history…';
  if (/\/patients/.test(url)) {
    if (method === 'POST' && /\/merge/.test(url)) return 'Merging patient records…';
    return writing
      ? (method === 'POST' ? 'Registering patient details…' : 'Updating patient information…')
      : 'Searching patient records…';
  }
  if (/\/test-orders?|\/orders?/.test(url)) return writing ? 'Saving test order…' : 'Loading test order details…';
  if (/\/invoices?|\/payments?/.test(url)) {
    if (/payment/.test(url)) return 'Recording payment securely…';
    if (method === 'POST' && /invoice/.test(url)) return 'Generating invoice…';
    return writing ? 'Updating billing details…' : 'Loading billing information…';
  }
  if (/\/specimens?|\/samples?/.test(url)) return writing ? 'Saving sample collection details…' : 'Loading specimen details…';
  if (/\/results?/.test(url)) {
    if (/validate|validation|approve|approval/.test(url)) return 'Validating laboratory results…';
    return writing ? 'Saving investigation results…' : 'Loading investigation results…';
  }
  if (/\/reports?/.test(url)) {
    if (/dispatch/.test(url)) return 'Preparing report for dispatch…';
    return writing ? 'Generating laboratory report…' : 'Loading laboratory reports…';
  }
  if (/\/analytics|\/dashboard|\/statistics/.test(url)) return 'Preparing laboratory analytics…';
  if (/\/system\/settings|\/settings/.test(url)) return writing ? 'Saving configuration…' : 'Loading settings…';
  if (/\/admin/.test(url)) return 'Loading administration settings…';

  return writing ? 'Saving your changes…' : 'Loading data…';
}

function shouldShowLoading(request: HttpRequest<unknown>): boolean {
  const url = request.url.toLowerCase();
  return !/\/actuator\/health|\/health(?:\?|$)|\/heartbeat(?:\?|$)|\/notifications\/unread/.test(url);
}

export const httpLoadingInterceptor: HttpInterceptorFn = (request, next) => {
  const loading = inject(HttpLoadingService);
  if (!shouldShowLoading(request)) return next(request);

  return defer(() => {
    let started = false;
    const delay = setTimeout(() => {
      started = true;
      loading.begin(resolveLoadingMessage(request));
    }, 300);

    return next(request).pipe(finalize(() => {
      clearTimeout(delay);
      if (started) loading.end();
    }));
  });
};
