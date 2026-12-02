package com.medpath.lis.billing.constants;

import java.util.Set;

public final class BillingConstants {
    public static final String INVOICE_SHEET_NAME = "Invoices";
    public static final String PAYMENT_SHEET_NAME = "Payments";
    public static final String INVOICE_NUMBER_PREFIX = "INV-";
    public static final String WORKBOOK_FILE_NAME = "Billing.xlsx";
    public static final String STATUS_UNPAID = "unpaid";
    public static final String STATUS_PAID = "paid";
    public static final String STATUS_PARTIAL = "partial";
    public static final String PAYMENT_STATUS_SETTLED = "settled";
    public static final String CURRENCY_CODE = "INR";
    public static final Set<String> ALLOWED_PAYMENT_METHODS =
            Set.of("cash", "upi", "card", "bank_transfer", "credit", "gateway");

    private BillingConstants() {}
}
