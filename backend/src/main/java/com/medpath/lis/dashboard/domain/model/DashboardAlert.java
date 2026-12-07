package com.medpath.lis.dashboard.domain.model;

public record DashboardAlert(
        String id, String type, String severity, String title, String createdAt,
        String resourceId, String status, String acknowledgedAt, String acknowledgedBy,
        String note, String idempotencyKey
) {
    public DashboardAlert acknowledge(String at, String actor, String note, String key) {
        return new DashboardAlert(id, type, severity, title, createdAt, resourceId,
                "acknowledged", at, actor, note == null ? "" : note, key);
    }
}
