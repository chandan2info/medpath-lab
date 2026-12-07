package com.medpath.lis.settings.domain.model;

/** Invoice upper bound and required payment for a slab; zero upper bound means unlimited. */
public record CollectionPaymentSlab(long maxInvoicePaise, long minimumPaymentPaise) {
}
