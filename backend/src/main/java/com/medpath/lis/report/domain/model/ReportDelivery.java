package com.medpath.lis.report.domain.model;

/** Delivery audit record for a finalized report revision. */
public record ReportDelivery(
        String deliveryId, String reportId, int version, String channel, String recipientRef,
        String status, String dispatchedAt, String dispatchedBy, String idempotencyKey
) {}
