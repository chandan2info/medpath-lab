package com.medpath.lis.report.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.service.PatientService;
import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.domain.model.ReportDelivery;
import com.medpath.lis.report.model.dto.*;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.service.BillingService;
import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.common.util.ActorDisplayName;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/v1/reports")
public class ReportController {
    private final ReportService reports;
    private final ResultService results;
    private final SpecimenService specimens;
    private final PatientService patients;
    private final OrderService orders;
    private final BillingService billing;

    public ReportController(ReportService reports, ResultService results, SpecimenService specimens, PatientService patients, OrderService orders, BillingService billing) {
        this.reports=reports; this.results=results; this.specimens=specimens; this.patients=patients; this.orders=orders; this.billing=billing;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ApiEnvelope<PageResponse<ReportDto>> list(@RequestParam(required=false) String status,@RequestParam(required=false) String query){
        List<ReportDto> items=reports.list(status,query).stream().map(this::toDto).toList();
        return ApiEnvelope.of(new PageResponse<>(items,""));
    }
    @GetMapping("/{reportId}")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ApiEnvelope<ReportDto> get(@PathVariable String reportId){return ApiEnvelope.of(toDto(reports.find(reportId)));}
    @GetMapping("/{reportId}/versions/{version}")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ApiEnvelope<ReportDto> getVersion(@PathVariable String reportId,@PathVariable int version){
        return ApiEnvelope.of(toDto(reports.findVersion(reportId,version)));
    }
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('REPORT_GENERATE')")
    public ApiEnvelope<ReportDto> generate(@Valid @RequestBody GenerateReportRequest request,@RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(toDto(reports.generate(request.resultSetId(),request.templateVersion(),key,actor())));
    }
    @GetMapping("/{reportId}/versions/{version}/content")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<byte[]> content(@PathVariable String reportId,@PathVariable int version){
        requireFullyPaidForRelease(reportId);
        byte[] content=reports.content(reportId,version);
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION,"inline; filename=\""+reportId+"-v"+version+".pdf\"")
                .body(content);
    }
    @PostMapping("/{reportId}/corrections")
    @PreAuthorize("hasAuthority('REPORT_GENERATE')")
    public ApiEnvelope<ReportDto> correct(@PathVariable String reportId,@Valid @RequestBody CorrectReportRequest request,
            @RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(toDto(reports.correct(reportId,request.reason(),request.templateVersion(),key,actor())));
    }
    @PostMapping("/{reportId}/versions/{version}/dispatch")
    @PreAuthorize("hasAuthority('REPORT_DISPATCH')")
    public ApiEnvelope<DeliveryResponse> dispatch(@PathVariable String reportId,@PathVariable int version,
            @Valid @RequestBody DispatchReportRequest request,@RequestHeader("Idempotency-Key") String key){
        requireFullyPaidForRelease(reportId);
        ReportDelivery d=reports.dispatch(reportId,version,request.channel(),request.recipientRef(),key,actor());
        return ApiEnvelope.of(new DeliveryResponse(d.deliveryId(),d.status()));
    }

    private ReportDto toDto(LabReport report) {
        LabResultSet result=results.review(report.resultSetId());
        Specimen specimen=specimens.findById(result.specimenId())
                .orElseThrow(()->new com.medpath.lis.common.exception.ResourceNotFoundException("The specimen linked to this report does not exist."));
        Patient patient=patients.findById(specimen.patientId())
                .orElseThrow(()->new com.medpath.lis.common.exception.ResourceNotFoundException("The patient linked to this report does not exist."));
        String orderCode = orders.findById(specimen.orderId()).map(com.medpath.lis.order.domain.model.LabOrder::orderCode).orElse("");
        Invoice invoice = billing.findByOrderId(specimen.orderId()).orElse(null);
        return ReportDto.from(report,result,specimen,patient,orderCode,invoice);
    }

    /**
     * Patient-facing PDF access and every dispatch channel require full settlement.
     * Internal report metadata/review remains readable while an invoice is partially paid.
     */
    private void requireFullyPaidForRelease(String reportId) {
        LabReport report = reports.find(reportId);
        LabResultSet result = results.review(report.resultSetId());
        Specimen specimen = specimens.findById(result.specimenId())
                .orElseThrow(() -> new com.medpath.lis.common.exception.ResourceNotFoundException("The specimen linked to this report does not exist."));
        Invoice invoice = billing.findByOrderId(specimen.orderId())
                .orElseThrow(() -> new BusinessValidationException("Report release is blocked because no invoice is linked to this order."));
        if (invoice.totalPaise() <= 0 || invoice.balancePaise() > 0 || invoice.paidPaise() < invoice.totalPaise()) {
            throw new BusinessValidationException("Report release is blocked until the invoice is fully paid. Outstanding balance: "
                    + String.format(java.util.Locale.ROOT, "%.2f", Math.max(0, invoice.balancePaise()) / 100.0) + " "
                    + invoice.currency() + ".");
        }
    }

    private String actor(){return ActorDisplayName.from(SecurityContextHolder.getContext().getAuthentication());}
    public record DeliveryResponse(String deliveryId,String status){}
}
