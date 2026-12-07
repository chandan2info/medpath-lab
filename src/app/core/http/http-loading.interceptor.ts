import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { defer, finalize } from 'rxjs';
import { HttpLoadingService } from './http-loading.service';

function resolveLoadingMessage(request: HttpRequest<unknown>): string {
  const method = request.method.toUpperCase();
  const url = request.url.toLowerCase();
  const writing = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  // Authentication and patient workflows.
  if (/\/auth\/(login|refresh)/.test(url)) return 'Securely signing you in…';
  if (/\/patients\/duplicate-candidates/.test(url)) return 'Checking for matching patient records…';
  if (/\/patients\/[^/?]+\/history/.test(url)) return 'Loading patient history…';
  if (/\/patients\/merge/.test(url)) return 'Merging patient records…';
  if (/\/patients(?:\/|$)/.test(url)) {
    return writing
      ? (method === 'POST' ? 'Registering patient details…' : 'Updating patient information…')
      : 'Searching patient records…';
  }

  // Test catalogue and order review must be checked before generic order routes.
  if (/\/test-catalog(?:\/|$)/.test(url)) return 'Loading laboratory test catalogue…';
  if (/\/orders\/[^/?]+\/review(?:\?|$)/.test(url)) return 'Preparing order summary…';
  if (/\/orders(?:\/|$)/.test(url) || /\/visits(?:\/|$)/.test(url)) {
    return writing ? 'Saving test order…' : 'Loading test order details…';
  }

  // Billing and payments.
  if (/\/billing\/invoices\/[^/?]+\/payments|\/billing\/payments/.test(url)) {
    return writing ? 'Recording payment securely…' : 'Loading payment details…';
  }
  if (/\/billing\/invoices(?:\/|$)/.test(url)) {
    if (method === 'POST') return 'Generating invoice…';
    if (writing) return 'Updating billing details…';
    return 'Refreshing outstanding payments…';
  }
  if (/\/system\/settings\/collection-payment-policy/.test(url)) return 'Loading billing settings…';

  // Specimen collection and tracking.
  if (/\/samples\/[^/?]+\/(events|labels)/.test(url)) return 'Retrieving sample tracking status…';
  if (/\/samples\/queue/.test(url)) return 'Loading sample tracking status…';
  if (/\/samples?(?:\/|$)/.test(url)) {
    return writing ? 'Saving sample collection details…' : 'Loading specimen details…';
  }

  // Result entry and validation use separate API route families.
  if (/\/validation(?:\/|$)/.test(url)) return writing
    ? 'Validating laboratory results…'
    : 'Loading results for validation…';
  if (/\/results(?:\/|$)/.test(url)) {
    if (/critical-notifications/.test(url) && writing) return 'Recording critical result notification…';
    return writing ? 'Saving investigation results…' : 'Loading investigation results…';
  }

  // Reports and operational screens.
  if (/\/reports\/.*\/dispatch|\/reports\/.*\/versions\/.*\/dispatch/.test(url)) {
    return 'Preparing report for dispatch…';
  }
  if (/\/reports(?:\/|$)/.test(url)) {
    return writing ? 'Generating laboratory report…' : 'Loading laboratory reports…';
  }
  if (/\/analytics|\/dashboard|\/statistics/.test(url)) return 'Preparing laboratory analytics…';
  if (/\/admin(?:\/|$)/.test(url)) return 'Loading administration settings…';
  if (/\/system\/settings|\/settings(?:\/|$)/.test(url)) {
    return writing ? 'Saving configuration…' : 'Loading settings…';
  }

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
      loading.begin(loading.actionMessage() ?? resolveLoadingMessage(request));
    }, 300);

    return next(request).pipe(finalize(() => {
      clearTimeout(delay);
      if (started) loading.end();
    }));
  });
};
