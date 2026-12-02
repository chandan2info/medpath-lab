package com.medpath.lis.specimen.model.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record CreateCollectionRequest(
        @NotBlank String orderId,
        @NotBlank String collectedAt,
        @NotEmpty List<@Valid ChecklistItemRequest> checklist,
        @Size(max=2000) String notes,
        @Size(max=100) String collectorName,
        @Size(max=30) String fastingStatus,
        @Size(max=200) String collectionSite
) {}
