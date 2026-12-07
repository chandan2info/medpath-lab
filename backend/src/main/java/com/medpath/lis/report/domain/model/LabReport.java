package com.medpath.lis.report.domain.model;

/** Immutable metadata for one archived report revision. */
public record LabReport(
        String id, String reportNumber, int version, String resultSetId, String status,
        String contentHash, String createdAt, String pdfPath, String templateVersion
) {}
