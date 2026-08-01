# Feature Specification: Dark mode toggle

**Feature Branch**: `001-dark-mode`

**Created**: 2026-07-15

**Status**: Approved

**Input**: User description: "Add a dark mode toggle"

## User Scenarios & Testing

### User Story 1 - Toggle dark mode (Priority: P1)

**Why this priority**: foundational for accessibility.

**Independent Test**: Click toggle, verify document root class.

**Acceptance Scenarios**:

1. **Given** no preference, **When** user clicks toggle, **Then** the document switches to dark mode and persists.
2. **Given** light mode was selected, **When** user clicks toggle, **Then** the system switches to dark mode.

### User Story 2 - System preference detection (Priority: P3)

**Why this priority**: nice-to-have.

**Independent Test**: Emulate prefers-color-scheme dark.

**Acceptance Scenarios**:

1. **Given** no preference, **When** page loads, **Then** dark mode is chosen when OS reports prefers-color-scheme dark.

## Requirements

- Theme preference stored in localStorage under key theme.
- Body class theme-dark toggled via React state.
