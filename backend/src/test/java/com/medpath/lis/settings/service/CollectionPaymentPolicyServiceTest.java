package com.medpath.lis.settings.service;

import com.medpath.lis.settings.domain.model.CollectionPaymentMethod;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.domain.model.CollectionPaymentSlab;
import com.medpath.lis.settings.repository.CollectionPaymentPolicyRepository;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class CollectionPaymentPolicyServiceTest {

    @Test
    void roundsPercentageRequirementUpToWholePaise() {
        CollectionPaymentPolicy policy = policy(CollectionPaymentMethod.PERCENTAGE, 20, 0, null, 1,
                List.of(new CollectionPaymentSlab(0, 1)));
        CollectionPaymentPolicyService service = service(policy);

        assertEquals(201L, service.minimumPaymentPaise(1_001L));
    }

    @Test
    void appliesPercentageFloorAndCap() {
        CollectionPaymentPolicy floorPolicy = policy(CollectionPaymentMethod.PERCENTAGE, 10, 10_000, null, 1,
                List.of(new CollectionPaymentSlab(0, 1)));
        assertEquals(10_000L, service(floorPolicy).minimumPaymentPaise(50_000L));

        CollectionPaymentPolicy capPolicy = policy(CollectionPaymentMethod.PERCENTAGE, 50, 0, 15_000L, 1,
                List.of(new CollectionPaymentSlab(0, 1)));
        assertEquals(15_000L, service(capPolicy).minimumPaymentPaise(100_000L));
    }

    @Test
    void neverRequiresMoreThanTheInvoiceTotal() {
        CollectionPaymentPolicy policy = policy(CollectionPaymentMethod.FIXED, 20, 0, null, 10_000,
                List.of(new CollectionPaymentSlab(0, 1)));
        assertEquals(350L, service(policy).minimumPaymentPaise(350L));
        assertEquals(0L, service(policy).minimumPaymentPaise(0L));
        assertEquals(0L, service(policy).minimumPaymentPaise(-1L));
    }

    @Test
    void selectsSlabAtInclusiveUpperBoundaryAndNextSlabAboveIt() {
        CollectionPaymentPolicy policy = policy(CollectionPaymentMethod.SLAB, 20, 0, null, 1,
                List.of(new CollectionPaymentSlab(50_000, 10_000),
                        new CollectionPaymentSlab(100_000, 20_000),
                        new CollectionPaymentSlab(0, 30_000)));
        CollectionPaymentPolicyService service = service(policy);

        assertEquals(10_000L, service.minimumPaymentPaise(50_000L));
        assertEquals(20_000L, service.minimumPaymentPaise(50_001L));
        assertEquals(30_000L, service.minimumPaymentPaise(100_001L));
    }

    @Test
    void rejectsInvalidSlabOrderingWhenUpdating() {
        CollectionPaymentPolicy invalid = policy(CollectionPaymentMethod.SLAB, 20, 0, null, 1,
                List.of(new CollectionPaymentSlab(50_000, 10_000),
                        new CollectionPaymentSlab(40_000, 20_000),
                        new CollectionPaymentSlab(0, 30_000)));

        assertThrows(IllegalArgumentException.class, () -> service(CollectionPaymentPolicy.defaults()).update(invalid));
    }

    @Test
    void validatesPolicyLoadedFromRepositoryBeforeCalculation() {
        CollectionPaymentPolicy invalid = policy(CollectionPaymentMethod.PERCENTAGE, 0, 0, null, 1,
                List.of(new CollectionPaymentSlab(0, 1)));

        assertThrows(IllegalArgumentException.class, () -> service(invalid).minimumPaymentPaise(10_000L));
    }

    @Test
    void rejectsNullSlabWithDomainValidationInsteadOfNullPointerException() {
        CollectionPaymentPolicy invalid = policy(CollectionPaymentMethod.SLAB, 20, 0, null, 1,
                java.util.Arrays.asList((CollectionPaymentSlab) null));

        assertThrows(IllegalArgumentException.class, () -> service(CollectionPaymentPolicy.defaults()).update(invalid));
    }

    private static CollectionPaymentPolicyService service(CollectionPaymentPolicy initial) {
        return new CollectionPaymentPolicyService(new CollectionPaymentPolicyRepository() {
            private CollectionPaymentPolicy current = initial;

            @Override
            public CollectionPaymentPolicy load() {
                return current;
            }

            @Override
            public void save(CollectionPaymentPolicy policy) {
                current = policy;
            }
        });
    }

    private static CollectionPaymentPolicy policy(CollectionPaymentMethod method, int percentage, long floor,
                                                   Long cap, long fixed, List<CollectionPaymentSlab> slabs) {
        return new CollectionPaymentPolicy(1, method, percentage, floor, cap, fixed, slabs);
    }
}
