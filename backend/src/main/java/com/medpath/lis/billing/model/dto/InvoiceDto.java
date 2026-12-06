package com.medpath.lis.billing.model.dto;

/** Invoice projection. Internal IDs are retained for API operations; linked business IDs are for display. */
public record InvoiceDto(
        String id, String invoiceNumber, String orderId, String currency,
        long totalPaise, long paidPaise, long balancePaise, String status, long version,
        String orderCode, String patientCode, String patientName
) {
    public InvoiceDto(String id, String invoiceNumber, String orderId, String currency,
                      long totalPaise, long paidPaise, long balancePaise, String status, long version) {
        this(id, invoiceNumber, orderId, currency, totalPaise, paidPaise, balancePaise, status, version, "", "", "");
    }
}
