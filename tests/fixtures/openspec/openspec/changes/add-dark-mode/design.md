# Design: add-dark-mode

CSS variables + React Context. No new dependencies.

## File layout

- `src/theme/ThemeProvider.tsx`
- `src/theme/theme.css`

## Sequence

1. Read `prefers-color-scheme` on first mount.
2. Apply `theme-dark` body class.
3. Toggle button calls into ThemeContext.

