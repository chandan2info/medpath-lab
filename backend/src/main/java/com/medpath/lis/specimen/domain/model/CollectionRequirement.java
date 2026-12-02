package com.medpath.lis.specimen.domain.model;
import java.util.List;
public record CollectionRequirement(String orderItemId, String specimenType, String containerType, List<String> checklist) {
    public CollectionRequirement { checklist = List.copyOf(checklist); }
}
