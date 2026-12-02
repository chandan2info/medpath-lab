package com.medpath.lis.result.service;

import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.domain.model.ResultValueHistory;
import java.util.List;

public interface ResultService {
    LabResultSet workspace(String specimenId);
    LabResultSet saveDraft(String specimenId, List<ResultValue> values, Long expectedVersion, String actor);
    LabResultSet submit(String resultSetId, long expectedVersion, String key, String actor);
    List<LabResultSet> list();
    List<LabResultSet> validationQueue();
    LabResultSet review(String resultSetId);
    List<ResultValueHistory> valueHistory(String valueId);
    LabResultSet decide(String resultSetId, String decision, long version, String note, String key, String actor);
    LabResultSet reopen(String resultSetId, long version, String reason, String key, String actor);
    List<ResultValue> criticalValues(String resultSetId);
}
