# MedPath LIS Architecture

This folder contains the architecture baseline and implementation-level design.

- [High-Level Design (HLD)](./HLD.md) — microservice boundaries, system context, communication, data ownership, offline deployment, security, NFRs and roadmap.
- [Low-Level Design (LLD)](./LLD.md) — service APIs, PostgreSQL ownership, event contracts, outbox/inbox, sagas, state machines, Angular integration, validation, consistency and tests.

## Architecture baseline

The proposed production target is a domain-oriented microservice architecture using Angular, Java/Spring Boot services, an API Gateway/BFF, RabbitMQ and PostgreSQL databases owned independently by each service. The intended first deployment is local/on-premise using Docker Compose and must support core workflows without internet access. There are no cross-service database joins or distributed transactions.

The current repository is still an Angular application with mock workflow services and browser local-storage persistence. The target backend services, gateway, broker, databases, production authentication, audit pipeline and deployment are designs—not implemented features.

The checked-in `package.json` was audited as Angular 17.3.x. Confirm the dependency baseline before planning Angular 20-specific work.
