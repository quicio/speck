# artifact-graph Specification

## Purpose
Define the artifact graph model, dependency validation, and
completion-state logic used by schema-driven workflows.

## Requirements

### Requirement: Schema Loading

The system SHALL load artifact graph definitions from YAML schema files within schema directories.

#### Scenario: Valid schema loaded

- **WHEN** a schema directory contains a valid `schema.yaml` file
- **THEN** the system returns an ArtifactGraph with all artifacts and dependencies

#### Scenario: Cyclic dependencies detected

- **WHEN** a schema contains cyclic artifact dependencies
- **THEN** the system throws an error listing the artifact IDs in the cycle

### Requirement: State Detection

The system SHALL detect artifact completion state by scanning the filesystem.

#### Scenario: Simple file exists

- **WHEN** an artifact generates `proposal.md` and the file exists
- **THEN** the artifact is marked as completed

