package com.medpath.lis.specimen.controller;

import com.medpath.lis.patient.model.ApiEnvelope;
import com.medpath.lis.specimen.model.*;
import com.medpath.lis.specimen.repository.ExcelSpecimenRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/samples")
public class SpecimenController {
    private final ExcelSpecimenRepository specimens;
    public SpecimenController(ExcelSpecimenRepository specimens){this.specimens=specimens;}

    @PostMapping("/collections")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<List<SpecimenDto>> collect(@Valid @RequestBody CreateCollectionRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey){
        return ApiEnvelope.of(specimens.collect(request,idempotencyKey));
    }

    @GetMapping("/queue")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<Map<String,Object>> queue(@RequestParam(required=false) String status,
            @RequestParam(required=false) String priority,@RequestParam(required=false) String query){
        return ApiEnvelope.of(Map.of("items",specimens.queue(status,priority,query),"nextCursor",""));
    }

    @GetMapping("/{sampleId}")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<SpecimenDto> get(@PathVariable String sampleId){
        return ApiEnvelope.of(specimens.findById(sampleId).orElseThrow(ExcelSpecimenRepository.SpecimenNotFoundException::new));
    }

    @PostMapping("/{sampleId}/receive")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> receive(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch,@RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(specimens.transition(sampleId,"receive",parseVersion(ifMatch),key,""));
    }

    @PostMapping("/{sampleId}/start-processing")
    @PreAuthorize("hasAuthority('SAMPLE_PROCESS')")
    public ApiEnvelope<SpecimenDto> startProcessing(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch,@RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(specimens.transition(sampleId,"start-processing",parseVersion(ifMatch),key,""));
    }

    @PostMapping("/{sampleId}/results-entered")
    @PreAuthorize("hasAuthority('SAMPLE_PROCESS')")
    public ApiEnvelope<SpecimenDto> resultsEntered(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch,@RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(specimens.transition(sampleId,"results-entered",parseVersion(ifMatch),key,""));
    }

    @PostMapping("/{sampleId}/reject")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> reject(@PathVariable String sampleId,@RequestBody Map<String,String> request,
            @RequestHeader("If-Match") String ifMatch,@RequestHeader("Idempotency-Key") String key){
        return ApiEnvelope.of(specimens.transition(sampleId,"reject",parseVersion(ifMatch),key,request.get("reason")));
    }

    @PostMapping("/{sampleId}/recollect")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> recollect(@PathVariable String sampleId,@RequestBody Map<String,String> request,
            @RequestHeader("Idempotency-Key") String key){
        SpecimenDto current=specimens.findById(sampleId).orElseThrow(ExcelSpecimenRepository.SpecimenNotFoundException::new);
        return ApiEnvelope.of(specimens.transition(sampleId,"recollect",current.version(),key,request.get("reason")));
    }

    @GetMapping("/{sampleId}/events")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<Map<String,Object>> events(@PathVariable String sampleId){
        return ApiEnvelope.of(Map.of("items",specimens.events(sampleId),"nextCursor",""));
    }

    @GetMapping("/{sampleId}/labels")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<SpecimenLabelDto> labels(@PathVariable String sampleId){
        return ApiEnvelope.of(specimens.label(sampleId));
    }

    @PostMapping("/{sampleId}/labels/reprints")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<Map<String,Object>> reprint(@PathVariable String sampleId,@RequestBody Map<String,Object> request,
            @RequestHeader("Idempotency-Key") String key){
        int version=((Number)request.getOrDefault("labelVersion",1)).intValue();
        return ApiEnvelope.of(specimens.reprintLabel(sampleId,version,String.valueOf(request.getOrDefault("reason","")),key));
    }

    private long parseVersion(String value){
        if(value==null||value.isBlank())throw new IllegalArgumentException("If-Match version is required.");
        try{return Long.parseLong(value.replace("\"","").trim());}
        catch(NumberFormatException ex){throw new IllegalArgumentException("Invalid If-Match version.");}
    }
}
