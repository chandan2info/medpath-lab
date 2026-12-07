package com.medpath.lis.specimen.constants;

import com.medpath.lis.specimen.domain.model.SpecimenStatus;

import java.util.List;
import java.util.Set;

public final class SpecimenConstants {
    public static final String SAMPLE_SHEET_NAME = "Samples";
    public static final String EVENT_SHEET_NAME = "Events";
    public static final String WORKBOOK_FILE_NAME = "Samples.xlsx";
    public static final String ACCESSION_NUMBER_PREFIX = "SMP-";
    public static final long MINIMUM_COLLECTION_PAYMENT_PAISE = 10_000L;

    public static final List<String> REQUIRED_CHECKLIST_ITEMS =
            List.of("identity", "barcode", "mixed", "sealed", "consent");
    public static final Set<String> REQUIRED_CHECKLIST = Set.copyOf(REQUIRED_CHECKLIST_ITEMS);
    public static final Set<String> REJECTABLE_STATUSES = Set.of(
            SpecimenStatus.COLLECTED.value(),
            SpecimenStatus.RECEIVED.value(),
            SpecimenStatus.PROCESSING.value());

    private SpecimenConstants() {}
}
