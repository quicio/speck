# Implementation Plan: dark mode

**Branch**: `001-dark-mode` | **Date**: 2026-07-15 | **Spec**: spec.md

**Status**: Draft

## Summary

Add a theme provider and toggle component. Use plain CSS variables for the theme palette and React Context for state distribution.

## Technical Context

**Language/Version**: TypeScript 5.6, React 18.3
**Primary Dependencies**: react, react-dom
**Testing**: vitest + @testing-library/react
**Target Platform**: Desktop browsers (macOS, Linux, Windows)
