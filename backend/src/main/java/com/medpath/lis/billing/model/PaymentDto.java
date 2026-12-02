package com.medpath.lis.billing.model;

public record PaymentDto(
        String id,long amountPaise,String currency,String method,String status,
        String providerReference,String recordedAt
) {}
