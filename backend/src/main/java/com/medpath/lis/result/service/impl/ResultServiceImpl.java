package com.medpath.lis.result.service.impl;

import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.domain.model.ResultValueHistory;
import com.medpath.lis.result.repository.ResultRepository;
import com.medpath.lis.result.service.ResultService;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
public class ResultServiceImpl implements ResultService {
    private final ResultRepository repository;
    public ResultServiceImpl(ResultRepository repository) { this.repository = repository; }
    public LabResultSet workspace(String specimenId) { return repository.workspace(specimenId); }
    public LabResultSet saveDraft(String specimenId, List<ResultValue> values, Long version, String actor) { return repository.saveDraft(specimenId, values, version, actor); }
    public LabResultSet submit(String id, long version, String key, String actor) { return repository.submit(id, version, key, actor); }
    public List<LabResultSet> list() { return repository.list(); }
    public List<LabResultSet> validationQueue() { return repository.validationQueue(); }
    public LabResultSet review(String id) { return repository.findById(id).orElseThrow(ResultNotFoundException::new); }
    public List<ResultValueHistory> valueHistory(String id) { return repository.valueHistory(id); }
    public LabResultSet decide(String id, String decision, long version, String note, String key, String actor) { return repository.decide(id, decision, version, note, key, actor); }
    public LabResultSet reopen(String id, long version, String reason, String key, String actor) { return repository.reopen(id, version, reason, key, actor); }
    public List<ResultValue> criticalValues(String id) { return repository.criticalValues(id); }

    public static class ResultNotFoundException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        public ResultNotFoundException() { super("The result set does not exist."); }
    }
}
