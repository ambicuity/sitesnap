/**
 * Capture session utilities.
 *
 * Most of the adaptive capture session logic (target switching, overlay rescanning,
 * coverage gap detection, backfill) has been removed in favor of the fast-capture
 * pre-computed position model. This module now only exports utilities that are
 * still referenced by other parts of the codebase.
 */
