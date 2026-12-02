package com.medpath.lis.billing.domain.model;

/** Domain command for recording a payment against an invoice. */
public record PaymentRecording(long amountPaise, String method, String providerReference) {
}
