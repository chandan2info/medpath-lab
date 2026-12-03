package com.medpath.lis.common.util;

import java.util.Collection;
import java.util.Locale;

/**
 * Generates readable, lab-wide sequential business identifiers.
 * Call from a synchronized repository write operation.
 */
public final class BusinessIdGenerator {
    private static final int MAX_SEQUENCE = 99_999;

    private BusinessIdGenerator() {}

    public static String next(String prefix, Collection<String> existingIds) {
        if (prefix == null || prefix.isBlank() || !prefix.endsWith("-")) {
            throw new IllegalArgumentException("A non-empty identifier prefix ending in '-' is required.");
        }
        int highest = 0;
        if (existingIds != null) {
            for (String existing : existingIds) {
                if (existing == null || !existing.startsWith(prefix)) continue;
                int separator = existing.lastIndexOf('-');
                if (separator < prefix.length() - 1 || separator == existing.length() - 1) continue;
                String suffix = existing.substring(separator + 1);
                if (!suffix.chars().allMatch(Character::isDigit)) continue;
                try {
                    highest = Math.max(highest, Integer.parseInt(suffix));
                } catch (NumberFormatException ignored) {
                    // Ignore legacy or malformed identifiers; valid identifiers remain untouched.
                }
            }
        }
        if (highest >= MAX_SEQUENCE) {
            throw new IllegalStateException("The " + prefix + " identifier sequence has reached its five-digit limit.");
        }
        return prefix + String.format(Locale.ROOT, "%05d", highest + 1);
    }
}
