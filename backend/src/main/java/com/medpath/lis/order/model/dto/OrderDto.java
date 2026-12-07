package com.medpath.lis.order.model.dto;

import java.util.List;

/** API projection keeps UUID keys for requests while providing business codes and patient details for display. */
public record OrderDto(
        String id, String orderCode, String visitId, String patientId, List<String> testIds,
        String priority, long subtotalPaise, long discountPaise, long totalPaise,
        String status, String createdAt, long version, String visitCode, String patientCode, String patientName
) {
    public OrderDto(String id, String orderCode, String visitId, String patientId, List<String> testIds,
                    String priority, long subtotalPaise, long discountPaise, long totalPaise,
                    String status, String createdAt, long version) {
        this(id, orderCode, visitId, patientId, testIds, priority, subtotalPaise, discountPaise,
                totalPaise, status, createdAt, version, "", "", "");
    }

    public OrderDto(String id, String orderCode, String visitId, String patientId, List<String> testIds,
                    String priority, long subtotalPaise, long discountPaise, long totalPaise,
                    String status, String createdAt, long version, String visitCode, String patientCode) {
        this(id, orderCode, visitId, patientId, testIds, priority, subtotalPaise, discountPaise,
                totalPaise, status, createdAt, version, visitCode, patientCode, "");
    }
}
