package com.medpath.lis.billing.domain.model;

/** Domain entity representing an invoice and its payment balance. */
public record Invoice(
        String id,
        String invoiceNumber,
        String orderId,
        String currency,
        long totalPaise,
        long paidPaise,
        long balancePaise,
        String status,
        long version
) {
}
