import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withComponentInputBinding, withHashLocation, withViewTransitions } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { correlationIdInterceptor } from './core/http/correlation-id.interceptor';
import { bearerTokenInterceptor } from './core/http/bearer-token.interceptor';
import { httpLoadingInterceptor } from './core/http/http-loading.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      // Static hosts may return their own 404 for deep links before the SPA
      // rewrite is applied. Keep client routes in the fragment so refreshes
      // always request the real app entry point at `/`.
      withHashLocation(),
      withComponentInputBinding(),   // route params as @Input()
      withViewTransitions(),         // native page transition animations
    ),
    provideHttpClient(withFetch(), withInterceptors([correlationIdInterceptor, httpLoadingInterceptor, bearerTokenInterceptor])),
  ],
};
