package com.medpath.lis.patient.model.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreatePatientRequest(
        @NotBlank @Size(max = 80) String givenName,
        @NotBlank @Size(max = 100) String familyName,
        @Pattern(regexp = "^$|^\\d{4}-\\d{2}-\\d{2}$") String dateOfBirth,
        @Pattern(regexp = "^$|^(female|male|other|unknown)$") String administrativeSex,
        @Pattern(regexp = "^$|^[6-9]\\d{9}$") String mobile,
        @Email @Size(max = 160) String email,
        @Size(max = 12) String bloodGroup,
        @Size(max = 250) String address
) {}
