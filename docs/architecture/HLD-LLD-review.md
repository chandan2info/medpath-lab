# MedPath LIS HLD and LLD verification

**Review date:** 29 November 2026
**Status:** Updated after the latest corrections on GitHub
**Repository branch reviewed:** `feature/nov-26`
**Local checkout:** The HLD and LLD are not present in the current local working tree; the latest versions were reviewed directly from GitHub.

## Documents reviewed

- [High-Level Design (HLD)](https://github.com/chandan2info/medpath-lab/blob/feature/nov-26/docs/architecture/HLD.md)
- [Low-Level Design (LLD)](https://github.com/chandan2info/medpath-lab/blob/feature/nov-26/docs/architecture/LLD.md)
- Latest relevant HLD updates: [readiness gap closure](https://github.com/chandan2info/medpath-lab/commit/f0d3ea7f78c39531ca0453c123ff53011072df7d), [operational criteria placement](https://github.com/chandan2info/medpath-lab/commit/77d94c080351e74641df175289c22a40caa8ab5d)
- Latest relevant LLD update: [readiness requirements](https://github.com/chandan2info/medpath-lab/commit/f790212f19a4929fc6258c07d1924bf3871efdf5)

## Verdict

**The corrected HLD and LLD are now sound and consistent as proposed target architecture documents.** They accurately describe the existing Angular application as a mock-backed prototype, and their target design aligns on service ownership, Gateway-only UI access, PostgreSQL per service, REST for synchronous operations, RabbitMQ events with outbox/inbox, saga coordination, offline on-premise operation, and immutable result/report versions.

The major gaps identified in the previous review have been materially addressed in the documents. The remaining gaps are bounded implementation details. The HLD/LLD should not be treated as proof that the services exist or that the system is ready for patient data: the LLD explicitly says the documents contain no executable database migrations or backend implementation.

## Corrections verified

- **Clinical result handling:** LLD now specifies typed input validation, unit checks, effective-date and demographic matching, deterministic reference-interval precedence, tie/overlap failure, unavailable-range behavior, and the rule that unknown/invalid values must never default to Normal.
- **Read and export auditing:** HLD/LLD now cover patient/history reads, report preview/content, print/download/export, critical-result views/acknowledgements, identity administration, and backup/restore. LLD also defines behavior if audit persistence fails.
- **Offline identity recovery:** LLD now defines signing-key storage, dual-control recovery, rotation, and fail-closed behavior after loss or compromise.
- **Operational readiness:** HLD/LLD add provisional hardware sizing and discussion-only RPO/RTO values, explicitly requiring benchmark and restore evidence before treating these as guarantees.
- **UI-to-API coverage:** LLD adds contracts for history, analytics, global search, notifications/alerts, label data/reprints, and critical-value state.
- **Migration scope:** LLD clearly says executable SQL/Flyway migrations are not included and explicitly marks the earlier single-schema / decimal-currency draft as non-authoritative. This resolves the prior ambiguity; the old draft must not be applied.

## Remaining items before implementation

### 1. Assign notification ownership

The LLD's additional API table names a “Notification read model” and “Notification capability,” but its service catalogue does not list a Notification service. Choose whether notification state and delivery belong to Results & Validation, Audit, or a separately owned Notification service. Define its database ownership, event producers, retry/escalation behavior, and service outage behavior before implementation.

### 2. Add result history API contract

The current Result Entry UI has a “View result history” action. The LLD defines draft, submit, validation, and critical-value endpoints, but I did not find an endpoint for retrieving a parameter/result-value revision history. Add a permission-checked, audited read contract with pagination/version semantics, or explicitly remove/map that UI action.

### 3. Clarify report preview/finalization mapping

The LLD supports generation from an approved result-set version and authorized PDF content retrieval, but the current UI has separate preview and finalise actions. State whether preview reads a draft report, a generated immutable version, or a view-only rendering, and which command creates/finalizes the durable version. Printing must remain distinct from dispatch.

### 4. Produce service-owned migrations during implementation

The absence of DDL is now explicitly documented and is acceptable for an architecture-documentation deliverable. Before backend implementation, author separate Flyway migrations for each service, including inbox/outbox, idempotency records, constraints, indexes, immutable revision handling, and report file references. Use `BIGINT` integer paise as specified. Do not use [the single-schema reference draft](./001_initial_schema.sql) as a production migration.

### 5. Validate clinical configuration with the laboratory

The interval algorithm is much more specific, but production use still depends on the lab approving its analyte datatypes, demographic profile inputs, unit conversions, method/specimen scopes, interval data, critical thresholds, and release policy when ranges are unavailable. The document correctly leaves clinical thresholds to the laboratory; validate these rules with representative approved examples before implementation.

## Architecture trade-offs and release gates

The on-premise microservice target is coherent with the requested direction and later LAN deployment. For a single workstation, it adds meaningful operational work: multiple services/databases, broker recovery, packaging, storage growth, key custody, and coordinated backups. Keep the proposed sizing and RPO/RTO values as hypotheses until tested on supported hardware and verified in an isolated full-stack restore drill.

Before production, demonstrate the full patient-to-report lifecycle with server-side authentication and authorization, tenant/site policy as applicable, durable audit, API error/retry/conflict behavior, idempotent commands, result safety controls, backups, and restore. Continue to label the current mock Angular app as demo-only until those controls are implemented.

## Summary for decision

| Area | Review result |
|---|---|
| HLD ↔ LLD alignment | Pass, with notification ownership to resolve |
| Current-state accuracy | Pass against repository audit |
| Clinical safety rules | Major correction verified; lab configuration and examples still required |
| API coverage | Improved substantially; result history and report preview mapping remain |
| Security/audit/identity | Major corrections verified; implementation and threat review remain |
| Database design | Ownership and migration policy clear; executable migrations intentionally deferred |
| Production readiness | Not established by these documents; requires implementation and operational verification |

**Overall:** approve the corrected HLD/LLD as the target architecture baseline, subject to the remaining contract decisions above. Do not interpret approval as production approval or as authorization to run the earlier SQL draft.
