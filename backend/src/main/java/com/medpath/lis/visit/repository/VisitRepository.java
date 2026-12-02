package com.medpath.lis.visit.repository;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import java.util.List;
import java.util.Optional;
/** Persistence port for patient visits. */
public interface VisitRepository {
 VisitDto create(CreateVisitRequest request);
 VisitDto create(CreateVisitRequest request, String idempotencyKey);
 List<VisitDto> findByPatientId(String patientId);
 Optional<VisitDto> findById(String id);
}
