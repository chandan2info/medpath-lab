package com.medpath.lis.report.repository.infrastructure.excel;

import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.specimen.domain.model.Specimen;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Dependency-free PDF renderer for an immutable local report snapshot. */
final class PdfReportRenderer {
    byte[] render(String reportNumber, int version, Specimen specimen, LabResultSet result, String correctionReason, String patientCode, String orderCode) {
        List<String> lines = new ArrayList<>();
        lines.add("MEDPATH LIS - LABORATORY REPORT");
        lines.add("Report: " + reportNumber + "   Version: " + version);
        lines.add("Patient: " + safe(specimen.patientName()) + "   Patient ID: " + safe(patientCode));
        lines.add("Specimen: " + safe(specimen.accessionNumber()) + "   Sample ID: " + safe(specimen.accessionNumber()));
        lines.add("Order ID: " + safe(orderCode) + "   Collected: " + safe(specimen.collectedAt()));
        lines.add("Result revision: " + result.revision() + "   Approved by: " + reviewerLabel(result.reviewedBy()));
        if (correctionReason != null && !correctionReason.isBlank()) lines.add("Correction reason: " + safe(correctionReason));
        lines.add("----------------------------------------------------------------");
        lines.add("Analyte | Result | Unit | Reference | Classification");
        for (ResultValue value : result.values()) {
            lines.add(safe(value.analyteId()) + " | " + display(value) + " | " + safe(value.unit()) + " | "
                    + safe(value.referenceText()) + " | " + safe(value.classification()));
        }
        lines.add("----------------------------------------------------------------");
        lines.add("Clinical interpretation requires review by an authorized pathologist.");
        lines.add("Generated at: " + java.time.Instant.now());
        return buildPdf(lines);
    }

    private String reviewerLabel(String value) {
        if (value == null || value.isBlank()) return "Not available";
        if (value.contains("passwordHash") || value.startsWith("MedPathUser[")) return "Authorized reviewer";
        return safe(value);
    }

    private String display(ResultValue value) {
        return switch (value.valueKind()) {
            case "numeric" -> value.valueNumeric() == null ? "" : value.valueNumeric().toString();
            case "boolean" -> value.valueBoolean() == null ? "" : value.valueBoolean().toString();
            case "coded" -> safe(value.valueCode());
            default -> safe(value.valueText());
        };
    }
    private String safe(String value) {
        if (value == null) return "";
        // The compact archived PDF uses the built-in Helvetica font. Normalize
        // common clinical symbols to readable ASCII rather than emitting '?'.
        return value.replace("µ", "u").replace("μ", "u").replace("×", "x")
                .replace("⁰", "^0").replace("¹", "^1").replace("²", "^2")
                .replace("³", "^3").replace("⁴", "^4").replace("⁵", "^5")
                .replace("⁶", "^6").replace("⁷", "^7").replace("⁸", "^8")
                .replace("⁹", "^9").replace("–", "-").replace("—", "-")
                .replaceAll("[^\\x20-\\x7E]", "?");
    }
    private byte[] buildPdf(List<String> lines) {
        StringBuilder stream = new StringBuilder("BT\n/F1 9 Tf\n48 790 Td\n");
        for (int i = 0; i < lines.size(); i++) {
            if (i > 0) stream.append("0 -16 Td\n");
            stream.append("(").append(escape(lines.get(i))).append(") Tj\n");
        }
        stream.append("ET\n");
        byte[] streamBytes = stream.toString().getBytes(StandardCharsets.US_ASCII);
        List<byte[]> objects = new ArrayList<>();
        objects.add(ascii("<< /Type /Catalog /Pages 2 0 R >>"));
        objects.add(ascii("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
        objects.add(ascii("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>"));
        objects.add(ascii("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"));
        ByteArrayOutputStream content = new ByteArrayOutputStream();
        content.writeBytes(ascii("<< /Length " + streamBytes.length + " >>\nstream\n"));
        content.writeBytes(streamBytes);
        content.writeBytes(ascii("endstream"));
        objects.add(content.toByteArray());

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        output.writeBytes(ascii("%PDF-1.4\n"));
        List<Integer> offsets = new ArrayList<>();
        for (int i = 0; i < objects.size(); i++) {
            offsets.add(output.size());
            output.writeBytes(ascii((i + 1) + " 0 obj\n"));
            output.writeBytes(objects.get(i));
            output.writeBytes(ascii("\nendobj\n"));
        }
        int xrefOffset = output.size();
        output.writeBytes(ascii("xref\n0 " + (objects.size() + 1) + "\n0000000000 65535 f \n"));
        for (Integer offset : offsets) output.writeBytes(ascii(String.format("%010d 00000 n \n", offset)));
        output.writeBytes(ascii("trailer\n<< /Size " + (objects.size() + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF"));
        return output.toByteArray();
    }
    private String escape(String value) {
        return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)");
    }
    private byte[] ascii(String value) { return value.getBytes(StandardCharsets.US_ASCII); }
}
