package com.medpath.lis.common.util;

import com.medpath.lis.auth.domain.model.MedPathUser;

import java.util.Collection;
import java.util.Locale;

/** Generates stable, sequential staff business identifiers independent of internal UUIDs. */
public final class StaffCodeGenerator {
    public static final String PREFIX = "STF-";
    private static final int MAX_SEQUENCE = 99_999;

    private StaffCodeGenerator() {}

    public static String next(Collection<MedPathUser> users) {
        int highest = 0;
        if (users != null) {
            for (MedPathUser user : users) {
                if (user == null || user.staffCode() == null || !user.staffCode().startsWith(PREFIX)) continue;
                String suffix = user.staffCode().substring(PREFIX.length());
                if (suffix.length() != 5 || !suffix.chars().allMatch(Character::isDigit)) continue;
                try { highest = Math.max(highest, Integer.parseInt(suffix)); }
                catch (NumberFormatException ignored) { /* Ignore malformed legacy values. */ }
            }
        }
        if (highest >= MAX_SEQUENCE) throw new IllegalStateException("The staff identifier sequence has reached its five-digit limit.");
        return PREFIX + String.format(Locale.ROOT, "%05d", highest + 1);
    }
}
