package com.medpath.lis.common.constants;

import java.time.format.DateTimeFormatter;

public final class IdentifierFormatConstants {
    public static final DateTimeFormatter YEAR_MONTH_FORMATTER = DateTimeFormatter.ofPattern("yyMM");
    public static final String SEQUENCE_NUMBER_FORMAT = "%05d";

    private IdentifierFormatConstants() {}
}
