package com.medpath.lis.result.model.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record SaveResultDraftRequest(@NotNull @Valid List<ResultValueDto> values) {}
