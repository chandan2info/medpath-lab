package com.medpath.lis.result.domain.model;

/** Immutable history snapshot of a changed analyte value. */
public record ResultValueHistory(
        String resultSetId, int revision, ResultValue value, String changedAt, String changedBy, String reason
) {}
