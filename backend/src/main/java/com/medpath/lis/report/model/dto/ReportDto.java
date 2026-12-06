package com.medpath.lis.report.model.dto;

import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.model.dto.ResultValueDto;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.patient.domain.model.Patient;
import java.util.List;

/** Report register metadata plus the patient/specimen/result projection required by the reports UI. */
public record ReportDto(
        String id, String reportNumber, int version, String resultSetId, String status,
        String contentHash, String createdAt, String sampleId, String patientId, String patientName,
        String dateOfBirth, String administrativeSex, String accessionNumber, String collectedAt,
        String orderId, List<String> testIds, List<ResultValueDto> values, String reviewedBy,
        List<String> specimenTypes
) {
    private static String reviewerLabel(String value) {
        if (value == null || value.isBlank()) return "Not available";
        if (value.contains("passwordHash") || value.startsWith("MedPathUser[")) return "Authorized reviewer";
        return value;
    }

    public static ReportDto from(LabReport report, LabResultSet result, Specimen specimen, Patient patient) {
        return new ReportDto(report.id(), report.reportNumber(), report.version(), report.resultSetId(),
                report.status(), report.contentHash(), report.createdAt(), specimen.accessionNumber(), patient.patientCode(),
                (patient.givenName() + " " + patient.familyName()).trim(), patient.dateOfBirth(),
                patient.administrativeSex(), specimen.accessionNumber(), specimen.collectedAt(),
                specimen.orderId(), specimen.testIds(), result.values().stream().map(ResultValueDto::from).toList(),
                reviewerLabel(result.reviewedBy()), specimen.specimenGroups().stream().map(group -> group.specimenType()).distinct().toList());
    }
}
