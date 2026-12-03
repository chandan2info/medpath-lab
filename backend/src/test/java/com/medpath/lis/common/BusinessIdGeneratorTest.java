package com.medpath.lis.common;

import com.medpath.lis.common.util.BusinessIdGenerator;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BusinessIdGeneratorTest {
    @Test
    void generatesFiveDigitContinuousIdsWithoutResettingForLegacyYearPrefixes() {
        assertEquals("VIS-00001", BusinessIdGenerator.next("VIS-", List.of()));
        assertEquals("VIS-00013", BusinessIdGenerator.next("VIS-",
                List.of("VIS-2601-00009", "VIS-2602-00012", "VIS-00008")));
    }

    @Test
    void ignoresMalformedAndUnrelatedIdentifiers() {
        assertEquals("ORD-00004", BusinessIdGenerator.next("ORD-",
                List.of("ORD-ABC", "ORD-00003-extra", "VIS-99999", "ORD-00002")));
    }

    @Test
    void rejectsSequenceOverflowInsteadOfCreatingAnInvalidIdentifier() {
        assertThrows(IllegalStateException.class,
                () -> BusinessIdGenerator.next("SMP-", List.of("SMP-99999")));
    }
}
