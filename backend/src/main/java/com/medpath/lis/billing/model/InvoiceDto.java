package com.medpath.lis.billing.model;

public record InvoiceDto(
        String id,String invoiceNumber,String orderId,String currency,
        long totalPaise,long paidPaise,long balancePaise,String status,long version
) {}
