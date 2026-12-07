package com.medpath.lis.patient.controller;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.service.BillingService;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.service.PatientService;
import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.service.VisitService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/v1/patients")
public class PatientHistoryController {
    private final PatientService patients;
    private final VisitService visits;
    private final OrderService orders;
    private final BillingService billing;
    private final SpecimenService specimens;
    private final ResultService results;
    private final ReportService reports;

    public PatientHistoryController(PatientService patients, VisitService visits, OrderService orders,
            BillingService billing, SpecimenService specimens, ResultService results, ReportService reports) {
        this.patients=patients; this.visits=visits; this.orders=orders; this.billing=billing;
        this.specimens=specimens; this.results=results; this.reports=reports;
    }

    @GetMapping("/{patientId}/history")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PatientHistoryResponse> history(@PathVariable String patientId) {
        Patient patient=patients.findById(patientId).orElseThrow(PatientController.PatientNotFoundException::new);
        List<Visit> patientVisits=visits.findByPatientId(patientId);
        List<PatientHistoryOrder> historyOrders=patientVisits.stream()
                .flatMap(visit->orders.findByVisitId(visit.id()).stream())
                .filter(order -> !"draft".equals(order.status()))
                .map(order->{
                    Invoice invoice=billing.findByOrderId(order.id()).orElse(null);
                    List<Payment> payments=invoice==null?List.of():billing.paymentHistory(invoice.id());
                    List<Specimen> sampleRecords=specimens.queue(null,null,patientId).stream()
                            .filter(sample->sample.orderId().equals(order.id())).toList();
                    List<String> specimenIds=sampleRecords.stream().map(Specimen::id).toList();
                    List<LabResultSet> resultSets=results.list().stream()
                            .filter(result->specimenIds.contains(result.specimenId())).toList();
                    List<String> resultIds=resultSets.stream().map(LabResultSet::id).toList();
                    List<LabReport> reportRecords=reports.list(null,null).stream()
                            .filter(report->resultIds.contains(report.resultSetId())).toList();
                    return new PatientHistoryOrder(order,invoice,payments,sampleRecords,resultSets,reportRecords);
                }).toList();
        return ApiEnvelope.of(new PatientHistoryResponse(patient,patientVisits,historyOrders));
    }

    public record PatientHistoryResponse(Patient patient,List<Visit> visits,List<PatientHistoryOrder> orders) {}
    public record PatientHistoryOrder(LabOrder order,Invoice invoice,List<Payment> payments,
            List<Specimen> specimens,List<LabResultSet> results,List<LabReport> reports) {}
}
