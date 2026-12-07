package com.medpath.lis.settings.service;

import com.medpath.lis.settings.domain.model.CollectionPaymentMethod;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.domain.model.CollectionPaymentSlab;
import com.medpath.lis.settings.repository.CollectionPaymentPolicyRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class CollectionPaymentPolicyService implements MinimumCollectionPaymentCalculator {
    private final CollectionPaymentPolicyRepository repository;

    public CollectionPaymentPolicyService(CollectionPaymentPolicyRepository repository) {
        this.repository = repository;
    }

    public CollectionPaymentPolicy current() {
        CollectionPaymentPolicy policy = repository.load();
        // Validate persisted data as well as incoming updates. A manually edited or
        // partially corrupted local settings file must never drive collection decisions.
        validate(policy);
        return policy;
    }

    public synchronized CollectionPaymentPolicy update(CollectionPaymentPolicy policy) {
        validate(policy);
        CollectionPaymentPolicy normalized = new CollectionPaymentPolicy(1, policy.method(), policy.percentage(),
                policy.minimumFloorPaise(), policy.maximumCapPaise(), policy.fixedAmountPaise(),
                List.copyOf(policy.slabs()));
        repository.save(normalized);
        return normalized;
    }

    @Override
    public long minimumPaymentPaise(long invoiceTotalPaise) {
        if (invoiceTotalPaise <= 0) return 0L;
        CollectionPaymentPolicy policy = current();
        long required = switch (policy.method()) {
            case PERCENTAGE -> percentageAmount(invoiceTotalPaise, policy);
            case FIXED -> policy.fixedAmountPaise();
            case SLAB -> slabAmount(invoiceTotalPaise, policy.slabs());
        };
        if (policy.method() == CollectionPaymentMethod.PERCENTAGE && policy.maximumCapPaise() != null && policy.maximumCapPaise() > 0) {
            required = Math.min(required, policy.maximumCapPaise());
        }
        return Math.min(invoiceTotalPaise, Math.max(0L, required));
    }

    private long percentageAmount(long invoiceTotalPaise, CollectionPaymentPolicy policy) {
        long percentageAmount = BigDecimal.valueOf(invoiceTotalPaise)
                .multiply(BigDecimal.valueOf(policy.percentage()))
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.CEILING).longValueExact();
        return Math.max(policy.minimumFloorPaise(), percentageAmount);
    }

    private long slabAmount(long invoiceTotalPaise, List<CollectionPaymentSlab> slabs) {
        return slabs.stream()
                .filter(slab -> slab.maxInvoicePaise() == 0 || invoiceTotalPaise <= slab.maxInvoicePaise())
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("The collection payment slab configuration is incomplete."))
                .minimumPaymentPaise();
    }

    private void validate(CollectionPaymentPolicy policy) {
        if (policy == null || policy.method() == null) throw new IllegalArgumentException("Select a collection payment method.");
        if (policy.schemaVersion() != 1) throw new IllegalArgumentException("Unsupported collection payment policy version.");
        if (policy.percentage() < 1 || policy.percentage() > 100) throw new IllegalArgumentException("Percentage must be between 1 and 100.");
        if (policy.minimumFloorPaise() < 0 || policy.fixedAmountPaise() <= 0) throw new IllegalArgumentException("Payment amounts must be positive.");
        if (policy.maximumCapPaise() != null && (policy.maximumCapPaise() <= 0 || policy.maximumCapPaise() < policy.minimumFloorPaise())) throw new IllegalArgumentException("Maximum cap must be greater than or equal to the minimum floor.");
        if (policy.slabs() == null || policy.slabs().isEmpty()) throw new IllegalArgumentException("Configure at least one payment slab.");
        long previous = 0L;
        boolean unlimitedSeen = false;
        for (int index = 0; index < policy.slabs().size(); index++) {
            CollectionPaymentSlab slab = policy.slabs().get(index);
            if (slab == null || slab.minimumPaymentPaise() <= 0 || slab.maxInvoicePaise() < 0)
                throw new IllegalArgumentException("Every slab must have a positive minimum payment and a valid invoice limit.");
            if (unlimitedSeen || (slab.maxInvoicePaise() != 0 && slab.maxInvoicePaise() <= previous))
                throw new IllegalArgumentException("Slab invoice limits must increase and the unlimited slab must be last.");
            if (slab.maxInvoicePaise() == 0) {
                if (index != policy.slabs().size() - 1) throw new IllegalArgumentException("The unlimited slab must be last.");
                unlimitedSeen = true;
            } else {
                previous = slab.maxInvoicePaise();
            }
        }
        if (policy.method() == CollectionPaymentMethod.SLAB && !unlimitedSeen)
            throw new IllegalArgumentException("Add a final slab for invoices above the configured ranges.");
    }
}
