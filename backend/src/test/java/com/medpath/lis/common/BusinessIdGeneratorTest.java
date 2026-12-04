package com.medpath.lis.common;

import com.medpath.lis.common.util.BusinessIdGenerator;
import org.junit.jupiter.api.Test;

import java.time.YearMonth;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BusinessIdGeneratorTest {
    private static final YearMonth DECEMBER_2026 = YearMonth.of(2026, 12);
    private static final YearMonth JANUARY_2027 = YearMonth.of(2027, 1);

    @Test
    void generatesMonthlyResetIdsUsingYearAndMonth() {
        assertEquals("PAT-2612-00001", BusinessIdGenerator.next("PAT-", List.of(), DECEMBER_2026));
        assertEquals("PAT-2612-00003", BusinessIdGenerator.next("PAT-",
                List.of("PAT-2612-00001", "PAT-2612-00002"), DECEMBER_2026));
        assertEquals("PAT-2701-00001", BusinessIdGenerator.next("PAT-",
                List.of("PAT-2612-00001", "PAT-2612-00002", "PAT-2612-00003"), JANUARY_2027));
    }

    @Test
    void ignoresLegacyContinuousIdsOtherMonthsAndMalformedIdentifiers() {
        assertEquals("ORD-2612-00003", BusinessIdGenerator.next("ORD-",
                List.of("ORD-00099", "ORD-2611-00080", "ORD-2612-00002",
                        "ORD-2612-ABC03", "ORD-2612-00003-extra", "VIS-2612-99999"),
                DECEMBER_2026));
    }

    @Test
    void rejectsSequenceOverflowInsteadOfCreatingAnInvalidIdentifier() {
        assertThrows(IllegalStateException.class,
                () -> BusinessIdGenerator.next("SMP-", List.of("SMP-2612-99999"), DECEMBER_2026));
    }

    @Test
    void rejectsInvalidPrefixAndMissingPeriod() {
        assertThrows(IllegalArgumentException.class,
                () -> BusinessIdGenerator.next("PAT", List.of(), DECEMBER_2026));
        assertThrows(IllegalArgumentException.class,
                () -> BusinessIdGenerator.next("PAT-", List.of(), null));
    }
}
