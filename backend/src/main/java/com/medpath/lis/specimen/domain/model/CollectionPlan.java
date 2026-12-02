package com.medpath.lis.specimen.domain.model;
import java.util.List;
public record CollectionPlan(String orderId, List<CollectionRequirement> requirements) {
    public CollectionPlan { requirements = List.copyOf(requirements); }
}
