package com.medpath.lis.result.repository;

import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.domain.model.ResultValueHistory;
import java.util.List;
import java.util.Optional;

public interface ResultRepository {
    LabResultSet workspace(String specimenId);
    LabResultSet saveDraft(String specimenId, List<ResultValue> values, Long expectedVersion, String actor);
    LabResultSet submit(String resultSetId, long expectedVersion, String idempotencyKey, String actor);
    List<LabResultSet> list();
    List<LabResultSet> validationQueue();
    Optional<LabResultSet> findById(String resultSetId);
    List<ResultValueHistory> valueHistory(String valueId);
    LabResultSet decide(String resultSetId, String decision, long expectedVersion, String note, String idempotencyKey, String actor);
    LabResultSet reopen(String resultSetId, long expectedVersion, String reason, String idempotencyKey, String actor);
    List<ResultValue> criticalValues(String resultSetId);
}
