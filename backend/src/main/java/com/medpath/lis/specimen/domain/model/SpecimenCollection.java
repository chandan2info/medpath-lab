package com.medpath.lis.specimen.domain.model;
import java.util.List;
/** Domain command for collecting specimens against a laboratory order. */
public record SpecimenCollection(String orderId, String collectedAt, List<ChecklistCompletion> checklist,
        String notes, String collectorName, String fastingStatus, String collectionSite) {
    public SpecimenCollection { checklist = List.copyOf(checklist); }
}
