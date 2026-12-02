package com.medpath.lis.specimen.controller;

import com.medpath.lis.common.api.ApiEnvelope;
import com.medpath.lis.specimen.model.dto.CollectionPlanDto;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class CollectionPlanController {
    private final SpecimenService specimens;
    public CollectionPlanController(SpecimenService specimens){this.specimens=specimens;}

    @GetMapping("/{orderId}/collection-plan")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<CollectionPlanDto> plan(@PathVariable String orderId){
        return ApiEnvelope.of(specimens.collectionPlan(orderId));
    }
}
