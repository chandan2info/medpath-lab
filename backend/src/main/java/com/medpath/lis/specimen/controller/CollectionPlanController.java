package com.medpath.lis.specimen.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.specimen.model.dto.CollectionPlanDto;
import com.medpath.lis.specimen.model.dto.CollectionRequirementDto;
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
        var plan = specimens.collectionPlan(orderId);
        var requirements = plan.requirements().stream()
                .map(item -> new CollectionRequirementDto(item.orderItemId(), item.specimenType(),
                        item.containerType(), item.checklist()))
                .toList();
        return ApiEnvelope.of(new CollectionPlanDto(plan.orderId(), requirements));
    }
}
