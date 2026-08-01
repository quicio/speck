# Proposal: add-dark-mode

## Why

Today the dashboard only has a light theme. A dark mode toggle
improves accessibility and matches user expectations.

## What Changes

- A toggle in the user menu.
- Persisted in localStorage.

## Capabilities

### New Capabilities

- `dark-mode`: theme switching + system preference detection.

## Impact

- `apps/dashboard/src/theme/*` (new).

