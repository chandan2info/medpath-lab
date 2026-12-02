package com.medpath.lis.visit.service;
import com.medpath.lis.visit.model.CreateVisitRequest;
import com.medpath.lis.visit.model.VisitDto;
import java.util.List;
public interface VisitService {
 VisitDto create(CreateVisitRequest request,String idempotencyKey);
 List<VisitDto> findByPatientId(String patientId);
}
