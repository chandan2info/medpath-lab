package com.medpath.lis.billing.domain.model;

/** Domain entity representing a payment recorded against an invoice. */
public record Payment(
        String id,
        long amountPaise,
        String currency,
        String method,
        String status,
        String providerReference,
        String recordedAt
) {
}
