package com.medpath.lis.report.repository;

import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.domain.model.ReportDelivery;
import java.util.List;
import java.util.Optional;

public interface ReportRepository {
    List<LabReport> list(String status, String query);
    Optional<LabReport> find(String id);
    Optional<LabReport> findVersion(String id, int version);
    LabReport generate(String resultSetId, String templateVersion, String idempotencyKey, String actor, String correctionReason);
    byte[] content(String id, int version);
    ReportDelivery dispatch(String id, int version, String channel, String recipientRef, String idempotencyKey, String actor);
}
