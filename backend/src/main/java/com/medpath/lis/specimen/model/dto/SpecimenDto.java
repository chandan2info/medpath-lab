package com.medpath.lis.specimen.model.dto;

import java.util.List;

public record SpecimenDto(
        String id,String accessionNumber,String barcode,String orderId,String patientId,String patientCode,String patientName,
        List<String> testIds,String priority,String status,String collectedAt,String statusChangedAt,
        String collector,String fastingStatus,String collectionSite,String notes,List<String> checklist,
        List<SpecimenGroupDto> specimenGroups,long version
) {}
