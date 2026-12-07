package com.medpath.lis.settings.repository;

import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;

public interface CollectionPaymentPolicyRepository {
    CollectionPaymentPolicy load();
    void save(CollectionPaymentPolicy policy);
}
