package com.medpath.lis.report.service.impl;

import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.common.exception.ResourceNotFoundException;
import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.domain.model.ReportDelivery;
import com.medpath.lis.report.repository.ReportRepository;
import com.medpath.lis.report.service.ReportService;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
public class ReportServiceImpl implements ReportService {
    private final ReportRepository repository;
    public ReportServiceImpl(ReportRepository repository) { this.repository = repository; }

    @Override public List<LabReport> list(String status, String query) { return repository.list(status, query); }
    @Override public LabReport find(String id) {
        return repository.find(id).orElseThrow(() -> new ResourceNotFoundException("The report does not exist."));
    }
    @Override public LabReport findVersion(String id, int version) {
        return repository.findVersion(id, version).orElseThrow(() -> new ResourceNotFoundException("The report version does not exist."));
    }
    @Override public LabReport generate(String resultSetId, String templateVersion, String key, String actor) {
        require(resultSetId, "Result set ID");
        require(templateVersion, "Template version");
        return repository.generate(resultSetId, templateVersion, key, actor, "");
    }
    @Override public LabReport correct(String reportId, String reason, String templateVersion, String key, String actor) {
        require(reportId, "Report ID");
        require(reason, "Correction reason");
        require(templateVersion, "Template version");
        LabReport report = find(reportId);
        return repository.generate(report.resultSetId(), templateVersion, key, actor, reason.trim());
    }
    @Override public byte[] content(String reportId, int version) {
        if (version < 1) throw new BusinessValidationException("Report version must be greater than zero.");
        return repository.content(reportId, version);
    }
    @Override public ReportDelivery dispatch(String reportId, int version, String channel, String recipientRef, String key, String actor) {
        require(reportId, "Report ID");
        require(channel, "Delivery channel");
        if (version < 1) throw new BusinessValidationException("Report version must be greater than zero.");
        if (("email".equals(channel) || "sms".equals(channel)) && (recipientRef == null || recipientRef.isBlank())) {
            throw new BusinessValidationException("A recipient reference is required for email or SMS dispatch.");
        }
        return repository.dispatch(reportId, version, channel, recipientRef, key, actor);
    }
    private void require(String value, String label) {
        if (value == null || value.isBlank()) throw new BusinessValidationException(label + " is required.");
    }
}
