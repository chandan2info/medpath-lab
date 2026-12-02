package com.medpath.lis.specimen.constants;

import java.util.List;
import java.util.Set;

public final class SpecimenConstants {
    public static final String SAMPLE_SHEET_NAME = "Samples";
    public static final String EVENT_SHEET_NAME = "Events";
    public static final String WORKBOOK_FILE_NAME = "Samples.xlsx";
    public static final String ACCESSION_NUMBER_PREFIX = "SMP-";

    public static final String STATUS_COLLECTED = "collected";
    public static final String STATUS_RECEIVED = "received";
    public static final String STATUS_PROCESSING = "processing";
    public static final String STATUS_RESULTS_ENTERED = "results_entered";
    public static final String STATUS_REJECTED = "rejected";

    public static final String ACTION_COLLECTED = "collected";
    public static final String ACTION_RECEIVE = "receive";
    public static final String ACTION_START_PROCESSING = "start-processing";
    public static final String ACTION_RESULTS_ENTERED = "results-entered";
    public static final String ACTION_REJECT = "reject";
    public static final String ACTION_RECOLLECT = "recollect";
    public static final String ACTION_LABEL_REPRINTED = "label-reprinted";

    public static final List<String> REQUIRED_CHECKLIST_ITEMS =
            List.of("identity", "barcode", "mixed", "sealed", "consent");
    public static final Set<String> REQUIRED_CHECKLIST = Set.copyOf(REQUIRED_CHECKLIST_ITEMS);
    public static final Set<String> REJECTABLE_STATUSES =
            Set.of(STATUS_COLLECTED, STATUS_RECEIVED, STATUS_PROCESSING);

    private SpecimenConstants() {}
}
