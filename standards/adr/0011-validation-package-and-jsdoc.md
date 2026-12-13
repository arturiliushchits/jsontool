# Validation package, Dependency Injection and JSDoc

* **Status:** Accepted
* **Date:** 2026-12-14

## Context and Problem Statement

Load testing identified JSON Schema validation as the primary request-side hot path:
`/api/validate/schema` and `/api/validate` consistently produced the slowest
validation percentiles and substantial CPU/event-loop load. The route created
dependencies directly and did not cache repeated schema or data checks.

How can this hot path be isolated and tested without introducing a heavy runtime
framework or the full build/type friction of TypeScript?

## Considered Options

* Keep validation classes and HTTP routing coupled in `server/routes/validation.js`.
* Extract a standalone validation package with constructor Dependency Injection.
* Add full TypeScript compilation and typings.

## Decision Outcome

Chosen option: "Extract a standalone validation package with constructor Dependency
Injection", because it isolates the measured bottleneck, makes dependencies
replaceable in tests, and supports a bounded LRU-style cache for repeated input.

JSDoc public contracts describe parameters and return types in JavaScript without
a TypeScript build step or developer-side compile friction.

### Consequences

* Good, because validation behavior is independently testable with fake dependencies.
* Good, because repeated schema/data payloads avoid repeated validator work.
* Bad, because JSDoc type safety is weaker than static TypeScript checking.
