package com.medpath.lis.visit.service;

import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.domain.model.VisitRegistration;

import java.util.List;

public interface VisitService {
    Visit create(VisitRegistration request, String key);
    List<Visit> findByPatientId(String patientId);
    List<Visit> findAll();
}
