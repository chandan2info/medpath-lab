package com.medpath.lis.specimen.domain.model;

/** Immutable audit event for a specimen workflow action. */
public record SpecimenEvent(String id, String type, String occurredAt, String actorId, String reason) {
}
