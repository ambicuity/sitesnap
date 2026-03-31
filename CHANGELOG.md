# Changelog

All notable changes to this project are documented in this file.
This project follows [Semantic Versioning](https://semver.org/) and uses the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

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
