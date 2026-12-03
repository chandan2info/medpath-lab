package com.medpath.lis.dashboard.repository;

import com.medpath.lis.dashboard.domain.model.DashboardAlert;
import java.util.List;
import java.util.Optional;

public interface DashboardAlertRepository {
    List<DashboardAlert> findAll();
    DashboardAlert save(DashboardAlert alert);
    Optional<DashboardAlert> findById(String id);
    DashboardAlert acknowledge(String id, String at, String actor, String note, String idempotencyKey);
}
