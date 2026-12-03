package com.medpath.lis.result.domain.model;

public record CriticalNotification(
        String id, String resultSetId, String specimenId, String criticalValues,
        String recipient, String channel, String notes, String confirmedAt,
        String confirmedBy, String idempotencyKey
) {}
