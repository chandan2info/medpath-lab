package com.medpath.lis.billing.domain.model;

/** Domain entity: UUID is the internal payment key; paymentReference is the operator-facing identifier. */
public record Payment(
        String id,
        String paymentReference,
        long amountPaise,
        String currency,
        String method,
        String status,
        String providerReference,
        String recordedAt
) {
    public Payment(String id, long amountPaise, String currency, String method, String status,
                   String providerReference, String recordedAt) {
        this(id, "", amountPaise, currency, method, status, providerReference, recordedAt);
    }
}
