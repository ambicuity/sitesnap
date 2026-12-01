# Changelog

All notable changes to this project are documented in this file.
This project follows [Semantic Versioning](https://semver.org/) and uses the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

## [1.0.5] - 2026-12-01

### Fixed

- Implemented the documented runtime per-site host access request: capture and
  page macros now request the site origin through `chrome.permissions` (declared
  via `optional_host_permissions`) and fail with a clear message when access is
  denied, instead of silently relying on ambient grants.
- Removed blocked top-level `data:` URL tab navigation from the export
  bookkeeping path; file delivery stays on `chrome.downloads`.
- Capture delete now also prunes the session's stored error entry.
- Bounded `chrome.storage.session` growth: per-session capture maps are pruned
  to the retained history window on every completed capture.
- Form scanner no longer pulls `password`/`hidden` field values into extension
  storage; sensitive values stay blank.
- Capture action is only enabled on `http:`/`https:` pages, so `file:`,
  `devtools:`, `view-source:`, and similar schemes no longer trigger a capture
  attempt that would fail or fall back to an unrelated tab.
- Sidepanel inspector only links out to `http:`/`https:` URLs; other schemes
  render as plain text.
- Sidepanel shows an explicit status message when no capture is available
  instead of silently rendering a placeholder.
- Editor export failures now surface an error status instead of an unhandled
  rejection; export filenames fall back to `capture` for non-latin titles.
- Popup no longer prompts for confirmation when the recent capture is already
  unavailable, and export filename host parsing is guarded.
- Synced the root `manifest.json` with the hardened permission model and
  removed the duplicated single-viewport capture result builder.

## [1.0.1] - 2026-03-31

### Changed

- Improved full-page capture performance with a faster capture hot path and lower average end-to-end runtime.
- Reduced per-frame overhead in capture processing to improve responsiveness on long pages.
- Tuned capture pacing behavior for better throughput while preserving reliability under browser limits.
- Refined capture release documentation and version metadata for the `1.0.1` release.

### Fixed

- Resolved top-header capture consistency issues in sticky/fixed-header pages.
- Improved frame-to-frame stability in capture sequencing and stitching inputs.

## [1.0.0] - 2026-03-20

### Added

- Initialized the `sitesnap` repository from a legacy full-page screenshot extension baseline.
- Rebranded product identity, ownership, and support contact for the new project structure.
- Established baseline contributor and workflow automation scaffolding.
