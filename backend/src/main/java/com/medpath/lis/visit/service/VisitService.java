package com.medpath.lis.visit.service;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import java.util.List;
public interface VisitService { VisitDto create(CreateVisitRequest request,String key); List<VisitDto> findByPatientId(String patientId); }
