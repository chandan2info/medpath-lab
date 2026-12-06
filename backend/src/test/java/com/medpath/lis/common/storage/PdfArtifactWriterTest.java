package com.medpath.lis.common.storage;

import com.medpath.lis.common.exception.LocalStorageException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class PdfArtifactWriterTest {
    @TempDir Path temporaryDirectory;

    private byte[] validPdf(String body) {
        return ("%PDF-1.4\n" + body + "\n%%EOF").getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    }

    @Test
    void writesAndReplacesValidatedPdfArtifact() throws Exception {
        Path target = temporaryDirectory.resolve("report-v1.pdf");

        PdfArtifactWriter.write(target, validPdf("first"));
        PdfArtifactWriter.write(target, validPdf("second"));

        assertArrayEquals(validPdf("second"), Files.readAllBytes(target));
    }

    @Test
    void invalidPdfDoesNotReplaceExistingArtifactAndCleansTemporaryFile() throws Exception {
        Path target = temporaryDirectory.resolve("report-v1.pdf");
        byte[] original = validPdf("previous");
        PdfArtifactWriter.write(target, original);

        assertThrows(LocalStorageException.class, () -> PdfArtifactWriter.write(target,
                "not-a-pdf".getBytes(java.nio.charset.StandardCharsets.US_ASCII)));

        assertArrayEquals(original, Files.readAllBytes(target));
        try (var files = Files.list(temporaryDirectory)) {
            assertFalse(files.anyMatch(file -> file.getFileName().toString().startsWith(".medpath-pdf-")));
        }
    }

    @Test
    void rejectsConcurrentWriterLock() throws Exception {
        Path target = temporaryDirectory.resolve("report-v1.pdf");
        Path lockPath = temporaryDirectory.resolve(".report-v1.pdf.lock");
        try (var channel = java.nio.channels.FileChannel.open(lockPath,
                java.nio.file.StandardOpenOption.CREATE, java.nio.file.StandardOpenOption.WRITE);
             var lock = channel.lock()) {
            assertThrows(LocalStorageException.class, () -> PdfArtifactWriter.write(target, validPdf("content")));
        }
        assertFalse(Files.exists(target));
    }
}
