## ADDED Requirements

### Requirement: Theme selection

The app SHALL let users switch between light and dark themes,
defaulting to the system preference.

#### Scenario: User toggles dark mode

- **WHEN** the user clicks the theme toggle
- **THEN** the app switches to dark mode and persists the choice

#### Scenario: System preference detected

- **GIVEN** no preference stored
- **WHEN** the app loads
- **THEN** the system preference is detected

### Requirement: Persistence

The choice SHALL be persisted across page reloads.

#### Scenario: Reload keeps theme

- **WHEN** the user reloads the page
- **THEN** the previously selected theme is restored

