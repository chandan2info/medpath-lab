package com.medpath.lis.specimen.controller;

import com.medpath.lis.patient.model.ApiEnvelope;
import com.medpath.lis.specimen.model.CollectionPlanDto;
import com.medpath.lis.specimen.repository.ExcelSpecimenRepository;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class CollectionPlanController {
    private final ExcelSpecimenRepository specimens;
    public CollectionPlanController(ExcelSpecimenRepository specimens){this.specimens=specimens;}

    @GetMapping("/{orderId}/collection-plan")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<CollectionPlanDto> plan(@PathVariable String orderId){
        return ApiEnvelope.of(specimens.collectionPlan(orderId));
    }
}
