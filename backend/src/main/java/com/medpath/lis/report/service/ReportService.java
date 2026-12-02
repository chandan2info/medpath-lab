package com.medpath.lis.report.service;

import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.domain.model.ReportDelivery;
import java.util.List;

public interface ReportService {
    List<LabReport> list(String status, String query);
    LabReport find(String id);
    LabReport findVersion(String id, int version);
    LabReport generate(String resultSetId, String templateVersion, String idempotencyKey, String actor);
    LabReport correct(String reportId, String reason, String templateVersion, String idempotencyKey, String actor);
    byte[] content(String reportId, int version);
    ReportDelivery dispatch(String reportId, int version, String channel, String recipientRef, String idempotencyKey, String actor);
}
