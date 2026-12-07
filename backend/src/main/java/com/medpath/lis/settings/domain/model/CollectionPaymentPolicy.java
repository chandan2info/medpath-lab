package com.medpath.lis.settings.domain.model;

import java.util.List;

/** Persisted policy used to calculate the minimum payment required before sample collection. */
public record CollectionPaymentPolicy(
        int schemaVersion,
        CollectionPaymentMethod method,
        int percentage,
        long minimumFloorPaise,
        Long maximumCapPaise,
        long fixedAmountPaise,
        List<CollectionPaymentSlab> slabs
) {
    public static CollectionPaymentPolicy defaults() {
        return new CollectionPaymentPolicy(1, CollectionPaymentMethod.PERCENTAGE, 20, 10_000L, null,
                10_000L, List.of(
                new CollectionPaymentSlab(50_000L, 10_000L),
                new CollectionPaymentSlab(100_000L, 20_000L),
                new CollectionPaymentSlab(250_000L, 50_000L),
                new CollectionPaymentSlab(500_000L, 100_000L),
                new CollectionPaymentSlab(0L, 125_000L)
        ));
    }
}
