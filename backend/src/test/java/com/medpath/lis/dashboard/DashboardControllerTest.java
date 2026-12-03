package com.medpath.lis.dashboard;

import com.medpath.lis.dashboard.controller.DashboardController;
import com.medpath.lis.dashboard.domain.model.DashboardAlert;
import com.medpath.lis.dashboard.repository.DashboardAlertRepository;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenStatus;
import com.medpath.lis.specimen.service.SpecimenService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class DashboardControllerTest {
    private final SpecimenService specimens = mock(SpecimenService.class);
    private final ResultService results = mock(ResultService.class);
    private final ReportService reports = mock(ReportService.class);
    private final DashboardAlertRepository alertRepository = mock(DashboardAlertRepository.class);
    private final DashboardController controller = new DashboardController(specimens, results, reports, alertRepository);

    @Test
    void summaryCountsActiveSpecimensValidationQueueAndGeneratedReports() {
        when(specimens.queue(null, null, null)).thenReturn(List.of(
                specimen("1", SpecimenStatus.COLLECTED.value()),
                specimen("2", SpecimenStatus.RECEIVED.value()),
                specimen("3", SpecimenStatus.PROCESSING.value()),
                specimen("4", SpecimenStatus.RESULTS_ENTERED.value()),
                specimen("5", SpecimenStatus.REJECTED.value())));
        when(results.validationQueue()).thenReturn(List.of(result("r1"), result("r2")));
        when(reports.list("generated", null)).thenReturn(List.of());

        var response = controller.summary();

        assertEquals(3L, response.data().pendingSpecimens());
        assertEquals(2, response.data().resultsAwaitingReview());
        assertEquals(0, response.data().reportsReady());
    }

    @Test
    void alertsReturnsCriticalClassifiedResultsOnly() {
        when(results.list()).thenReturn(List.of(\n                resultWithValue("critical-result", "critical high"),\n                resultWithValue("normal-result", "normal")));\n        when(alertRepository.findAll()).thenReturn(List.of(new DashboardAlert("critical-result",\n                "critical_result", "critical", "Critical result requires attention: CBC.HB",\n                "2026-12-03T10:00:00Z", "critical-result", "open", "", "", "", "")));

        var response = controller.alerts(null, 20);

        assertEquals(1, response.data().items().size());
        assertEquals("critical-result", response.data().items().get(0).id());
        assertEquals("open", response.data().items().get(0).status());
        assertEquals("critical_result", response.data().items().getFirst().type());
        assertEquals("critical-result", response.data().items().getFirst().resourceId());
    }

    private Specimen specimen(String id, String status) {
        return new Specimen(id, id, id, "order", "patient", "Patient", List.of(), "routine",
                status, "2026-12-03T10:00:00Z", "2026-12-03T10:00:00Z", "operator",
                "", "", "", List.of(), List.of(), 1, 1);
    }

    private LabResultSet result(String id) {
        return new LabResultSet(id, "specimen", 1, "submitted", 1, List.of(),
                "2026-12-03T10:00:00Z", "2026-12-03T10:00:00Z", null, null, null, null);
    }

    private LabResultSet resultWithValue(String id, String classification) {
        ResultValue value = new ResultValue("value", "CBC.HB", "numeric", 5.0, null,
                null, null, "g/dL", "12-16", classification);
        return new LabResultSet(id, "specimen", 1, "submitted", 1, List.of(value),
                "2026-12-03T10:00:00Z", "2026-12-03T10:00:00Z", null, null, null, null);
    }
}
