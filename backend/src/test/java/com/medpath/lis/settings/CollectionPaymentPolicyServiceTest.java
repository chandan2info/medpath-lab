package com.medpath.lis.settings;

import com.medpath.lis.settings.domain.model.CollectionPaymentMethod;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.domain.model.CollectionPaymentSlab;
import com.medpath.lis.settings.repository.CollectionPaymentPolicyRepository;
import com.medpath.lis.settings.service.CollectionPaymentPolicyService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CollectionPaymentPolicyServiceTest {
    private static final class InMemoryPolicyRepository implements CollectionPaymentPolicyRepository {
        private CollectionPaymentPolicy policy = CollectionPaymentPolicy.defaults();
        @Override public CollectionPaymentPolicy load() { return policy; }
        @Override public void save(CollectionPaymentPolicy updated) { policy = updated; }
    }

    @Test
    void percentagePolicyUsesConfiguredPercentageAndMinimumFloor() {
        var service = new CollectionPaymentPolicyService(new InMemoryPolicyRepository());

        assertThat(service.minimumPaymentPaise(200_000L)).isEqualTo(40_000L);
        assertThat(service.minimumPaymentPaise(30_000L)).isEqualTo(10_000L);
    }

    @Test
    void percentagePolicyHonoursOptionalMaximumCap() {
        var repository = new InMemoryPolicyRepository();
        var service = new CollectionPaymentPolicyService(repository);
        service.update(new CollectionPaymentPolicy(1, CollectionPaymentMethod.PERCENTAGE,
                20, 10_000L, 50_000L, 10_000L, CollectionPaymentPolicy.defaults().slabs()));

        assertThat(service.minimumPaymentPaise(500_000L)).isEqualTo(50_000L);
    }

    @Test
    void fixedPolicyRequiresConfiguredAmountButNeverMoreThanInvoiceTotal() {
        var repository = new InMemoryPolicyRepository();
        var service = new CollectionPaymentPolicyService(repository);
        service.update(new CollectionPaymentPolicy(1, CollectionPaymentMethod.FIXED,
                20, 10_000L, null, 25_000L, CollectionPaymentPolicy.defaults().slabs()));

        assertThat(service.minimumPaymentPaise(100_000L)).isEqualTo(25_000L);
        assertThat(service.minimumPaymentPaise(15_000L)).isEqualTo(15_000L);
    }

    @Test
    void slabPolicySelectsFirstMatchingInvoiceRange() {
        var repository = new InMemoryPolicyRepository();
        var service = new CollectionPaymentPolicyService(repository);
        service.update(new CollectionPaymentPolicy(1, CollectionPaymentMethod.SLAB,
                20, 10_000L, null, 10_000L, List.of(
                new CollectionPaymentSlab(50_000L, 10_000L),
                new CollectionPaymentSlab(100_000L, 20_000L),
                new CollectionPaymentSlab(0L, 50_000L)
        )));

        assertThat(service.minimumPaymentPaise(75_000L)).isEqualTo(20_000L);
        assertThat(service.minimumPaymentPaise(150_000L)).isEqualTo(50_000L);
    }

    @Test
    void rejectsSlabRangesThatAreNotIncreasingOrDoNotHaveAnUnlimitedFinalRange() {
        var service = new CollectionPaymentPolicyService(new InMemoryPolicyRepository());
        var invalid = new CollectionPaymentPolicy(1, CollectionPaymentMethod.SLAB,
                20, 10_000L, null, 10_000L, List.of(
                new CollectionPaymentSlab(100_000L, 10_000L),
                new CollectionPaymentSlab(50_000L, 20_000L)
        ));

        assertThatThrownBy(() -> service.update(invalid))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("increase");
    }

    @Test
    void zeroOrNegativeInvoiceNeverReceivesACollectionMinimum() {
        var service = new CollectionPaymentPolicyService(new InMemoryPolicyRepository());

        assertThat(service.minimumPaymentPaise(0L)).isZero();
        assertThat(service.minimumPaymentPaise(-1L)).isZero();
    }
}
