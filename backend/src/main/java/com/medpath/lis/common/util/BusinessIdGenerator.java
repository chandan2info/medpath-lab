package com.medpath.lis.common.util;

import com.medpath.lis.common.constants.IdentifierFormatConstants;

import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Collection;
import java.util.Locale;

/**
 * Generates readable, monthly-reset business identifiers.
 * Call from a synchronized repository write operation.
 */
public final class BusinessIdGenerator {
    private static final int MAX_SEQUENCE = 99_999;
    private static final ZoneId BUSINESS_TIME_ZONE = ZoneId.of("Asia/Kolkata");

    private BusinessIdGenerator() {}

    public static String next(String prefix, Collection<String> existingIds) {
        return next(prefix, existingIds, YearMonth.now(BUSINESS_TIME_ZONE));
    }

    public static String next(String prefix, Collection<String> existingIds, YearMonth period) {
        if (prefix == null || prefix.isBlank() || !prefix.endsWith("-")) {
            throw new IllegalArgumentException("A non-empty identifier prefix ending in '-' is required.");
        }
        if (period == null) {
            throw new IllegalArgumentException("Identifier period is required.");
        }

        String periodPart = period.format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER);
        String periodPrefix = prefix + periodPart + "-";
        int highest = 0;
        if (existingIds != null) {
            for (String existing : existingIds) {
                if (existing == null || !existing.startsWith(periodPrefix)) continue;
                String suffix = existing.substring(periodPrefix.length());
                if (suffix.length() != 5 || !suffix.chars().allMatch(Character::isDigit)) continue;
                try {
                    highest = Math.max(highest, Integer.parseInt(suffix));
                } catch (NumberFormatException ignored) {
                    // Ignore malformed identifiers; existing valid identifiers remain untouched.
                }
            }
        }
        if (highest >= MAX_SEQUENCE) {
            throw new IllegalStateException("The " + periodPrefix + " identifier sequence has reached its five-digit limit.");
        }
        return periodPrefix + String.format(Locale.ROOT, IdentifierFormatConstants.SEQUENCE_NUMBER_FORMAT, highest + 1);
    }
}
