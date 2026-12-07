package com.medpath.lis.settings.service;

/** Calculates the invoice-level minimum payment required before specimen collection. */
@FunctionalInterface
public interface MinimumCollectionPaymentCalculator {
    long minimumPaymentPaise(long invoiceTotalPaise);
}
