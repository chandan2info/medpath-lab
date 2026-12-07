package com.medpath.lis.billing.model.dto;

/** Payment API projection keeps the internal key while exposing a readable payment reference. */
public record PaymentDto(
        String id, String paymentReference, long amountPaise, String currency, String method, String status,
        String providerReference, String recordedAt
) {
    public PaymentDto(String id, long amountPaise, String currency, String method, String status,
                      String providerReference, String recordedAt) {
        this(id, "", amountPaise, currency, method, status, providerReference, recordedAt);
    }
}
