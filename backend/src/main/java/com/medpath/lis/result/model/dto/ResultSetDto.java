package com.medpath.lis.result.model.dto;

import com.medpath.lis.result.domain.model.LabResultSet;
import java.util.List;

public record ResultSetDto(
        String id, String specimenId, int revision, String status, long version,
        List<ResultValueDto> values, String createdAt, String updatedAt,
        String submittedAt, String reviewedAt, String reviewedBy, String reviewNote
) {
    public static ResultSetDto from(LabResultSet result) {
        return new ResultSetDto(result.id(), result.specimenId(), result.revision(), result.status(), result.version(),
                result.values().stream().map(ResultValueDto::from).toList(), result.createdAt(), result.updatedAt(),
                result.submittedAt(), result.reviewedAt(), result.reviewedBy(), result.reviewNote());
    }
}
