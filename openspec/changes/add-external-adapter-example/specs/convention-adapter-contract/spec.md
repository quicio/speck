# convention-adapter-contract Specification (delta)

## Purpose

Make external adapter registration a tested, documented capability
instead of a README claim.

## Requirements

### Requirement: External Registration Demonstrated

The repository MUST contain a runnable example adapter outside `src/`
and an integration test that registers it and observes its artifacts
in a merged `CanonicalGraph`. The example MUST satisfy the same
contract invariants as built-in adapters.

#### Scenario: Example adapter merges with built-ins

- **WHEN** the example adapter is registered and `resolveAndLoad` runs
  over a workspace containing both its fixture and a built-in
  convention
- **THEN** the merged graph contains artifacts from both convention
  ids
- **AND** the example's diagnostics are namespaced
  `example-changelog/*`

#### Scenario: Registry documented honestly

- **WHEN** a plugin author reads the Custom adapters documentation
- **THEN** it states that registration happens in-process via
  `adapterRegistry.register()`
- **AND** it states whether config-driven dynamic module loading is
  implemented
