package com.medpath.lis.analytics.service;

import com.medpath.lis.analytics.model.dto.AnalyticsSummaryDto;
import java.time.LocalDate;

public interface AnalyticsService {
    AnalyticsSummaryDto summarize(LocalDate from, LocalDate to, String department);
}
