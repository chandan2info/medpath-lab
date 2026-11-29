/** Shared transport envelope from the Gateway; feature DTOs stay feature-owned. */
export interface ApiEnvelope<T> {
  data: T;
  meta: ApiResponseMeta;
}

export interface ApiResponseMeta {
  correlationId?: string;
  requestId?: string;
  nextCursor?: string | null;
  asOf?: string;
  projectionLagSeconds?: number;
  partialSources?: string[];
}

export interface CursorPage<T> {
  items: T[];
  nextCursor?: string | null;
}

/** Error body currently specified by the MedPath Gateway contract. */
export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string>;
  };
  meta: Pick<ApiResponseMeta, 'correlationId'>;
}
