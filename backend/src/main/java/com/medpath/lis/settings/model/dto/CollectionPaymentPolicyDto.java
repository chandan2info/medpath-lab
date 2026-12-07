package com.medpath.lis.settings.model.dto;

import com.medpath.lis.settings.domain.model.CollectionPaymentMethod;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.domain.model.CollectionPaymentSlab;

import java.util.List;

/** API representation of the administrator-managed sample collection payment policy. */
public record CollectionPaymentPolicyDto(
        int schemaVersion,
        CollectionPaymentMethod method,
        int percentage,
        long minimumFloorPaise,
        Long maximumCapPaise,
        long fixedAmountPaise,
        List<CollectionPaymentSlab> slabs
) {
    public static CollectionPaymentPolicyDto from(CollectionPaymentPolicy policy) {
        return new CollectionPaymentPolicyDto(policy.schemaVersion(), policy.method(), policy.percentage(),
                policy.minimumFloorPaise(), policy.maximumCapPaise(), policy.fixedAmountPaise(), policy.slabs());
    }

    public CollectionPaymentPolicy toDomain() {
        return new CollectionPaymentPolicy(schemaVersion, method, percentage, minimumFloorPaise,
                maximumCapPaise, fixedAmountPaise, slabs);
    }
}
