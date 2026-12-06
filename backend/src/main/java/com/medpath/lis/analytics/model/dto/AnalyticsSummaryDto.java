package com.medpath.lis.analytics.model.dto;

import java.util.List;

/** Read-only, date-scoped analytics projection assembled from the authoritative workflow domains. */
public record AnalyticsSummaryDto(
        String from, String to, String department, List<String> departments,
        int totalOrders, int collectedSamples, int processedSamples, int reportsDelivered,
        long paymentsReceivedPaise, long outstandingDuesPaise, int collectionRatePct,
        Long averageTatMinutes, int criticalResultSets,
        List<TrendPoint> trend, List<StatusSlice> statusBreakdown,
        List<DepartmentTat> departmentTat, List<TopTest> topTests,
        List<ReferringProvider> referringProviders, List<Alert> alerts
) {
    public record TrendPoint(String label, int samples, Long averageTatMinutes) {}
    public record StatusSlice(String status, String label, int count) {}
    public record DepartmentTat(String department, int samples, double averageHours, double targetHours) {}
    public record TopTest(String testId, String name, int orderCount, long revenuePaise) {}
    public record ReferringProvider(String name, int referralCount, long revenuePaise) {}
    public record Alert(String code, String severity, String title, String description, int count) {}
}
