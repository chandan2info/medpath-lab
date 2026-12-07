package com.medpath.lis.result.domain.model;

import java.util.List;

/** Versioned result set for one collected specimen. */
public record LabResultSet(
        String id, String specimenId, int revision, String status, long version,
        List<ResultValue> values, String createdAt, String updatedAt, String submittedAt,
        String reviewedAt, String reviewedBy, String reviewNote
) {
    public LabResultSet {
        values = List.copyOf(values == null ? List.of() : values);
    }
}
