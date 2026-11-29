# MedPath LIS Architecture

This folder contains the architecture baseline and implementation-level design.

- [High-Level Design (HLD)](./HLD.md) — system context, target architecture, modules, workflows, data architecture, security, deployment, NFRs and roadmap.
- [Low-Level Design (LLD)](./LLD.md) — source layout, domain model, proposed SQLite schema, state machines, use cases, IPC contracts, validation, transactions and tests.

## Reading this design

The documents distinguish the **current repository implementation** from the **proposed production target**. The current code is an Angular application with mock workflow services and browser local-storage persistence. Electron, SQLite, production authentication, audit storage, backup/restore and instrument integrations are target designs, not claims about already shipped functionality.

The checked-in `package.json` currently declares Angular 17.3.x. Confirm the dependency baseline before implementing any Angular 20-specific work.
