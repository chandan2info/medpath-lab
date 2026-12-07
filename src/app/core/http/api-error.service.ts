import { HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { ApiErrorEnvelope } from './api-response.models';

export interface NormalizedApiError {
  status: number;
  code: string;
  message: string;
  fieldErrors: Record<string, string>;
  correlationId?: string;
  retryable: boolean;
}

@Injectable({ providedIn: 'root' })
export class ApiErrorService {
  normalize(error: unknown): NormalizedApiError {
    if (!(error instanceof HttpErrorResponse)) {
      return { status: 0, code: 'CLIENT_ERROR', message: 'The request could not be completed.', fieldErrors: {}, retryable: false };
    }
    const body = error.error as (Partial<ApiErrorEnvelope> & { detail?: string; title?: string; type?: string }) | null;
    const apiError = body?.error;
    const status = error.status;
    return {
      status,
      code: apiError?.code ?? body?.type ?? (status === 0 ? 'NETWORK_ERROR' : 'REQUEST_FAILED'),
      message: apiError?.message ?? body?.detail ?? body?.title ?? (status === 0 ? 'The service is unavailable. Check the connection and retry.' : 'The request could not be completed.'),
      fieldErrors: apiError?.fieldErrors ?? {},
      correlationId: body?.meta?.correlationId,
      retryable: status === 0 || status === 408 || status === 429 || status >= 500,
    };
  }
}
