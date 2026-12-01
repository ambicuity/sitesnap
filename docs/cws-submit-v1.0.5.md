# SiteSnap Chrome Web Store Submission Handoff (v1.0.5)

## Package
- Upload file: `sitesnap-cws-upload-v1.0.5.zip`
- File location: `/Users/ritesh/Downloads/submission_folder/chrome extension/sitesnap/sitesnap-cws-upload-v1.0.5.zip`
- Contents: `dist/` build output only (34 files, no metadata files)

## Build/Test status
- `npm run build`: passed (includes manifest permission hardening check)
- `npm run test`: passed (`62` files, `187` tests)
- Full expert QA audit completed: all errors, bugs, and feature gaps found were
  fixed and covered by regression tests (see `CHANGELOG.md` `1.0.5` entry and
  `tests/background-1.0.5-hardening-contract.test.js`).

## Manifest facts (from built `dist/manifest.json`)
- Name: `SiteSnap`
- Version: `1.0.5`
- Manifest version: `3`
- Permissions: `activeTab`, `tabs`, `storage`, `scripting`, `sidePanel`, `downloads`
- Optional host permissions: `http://*/*`, `https://*/*` (requested at runtime
  per site when capture starts)
- Host permissions: none declared

## Listing copy
### Summary
Capture full-page screenshots, annotate quickly, and export polished PNG/JPEG/PDF files from a side-panel-first workflow.

### Description
SiteSnap helps you capture and communicate website state with production-ready visuals.

Core capabilities:
- Full-page capture with adaptive scroll planning and stitching.
- Annotation workflow with crop, blur, highlight, text, lasso, shape, note, and signature tools.
- Export to PNG, JPEG, and paginated PDF.
- Side panel + workspace + dedicated editor flows.
- Local-first controls for settings, history preference, and download behavior.

Privacy and control:
- Site access is requested at runtime per site when capture starts.
- Capture history persistence is optional and disabled by default.
- Exported files are saved to your local Downloads location.

Support:
- Repository / issues: `https://github.com/ambicuity/sitesnap`
- Privacy policy: `https://github.com/ambicuity/sitesnap/blob/main/PRIVACY_POLICY.md`

## Assets to upload
- Screenshot 1: `screenshots/active-screenshot.png` (`640x400`)
- Screenshot 2: `screenshots/finished-screenshot.png` (`640x400`)
- Promo: `promo-440-280.png` (`440x280`)

## Privacy tab
- Privacy policy URL:
  - `https://github.com/ambicuity/sitesnap/blob/main/PRIVACY_POLICY.md`
- Behavior alignment points:
  - Runtime per-site host access request (implemented in `1.0.5` via
    `chrome.permissions`: approve the prompt when capture starts).
  - Local storage of capture/settings metadata.
  - Optional persisted history (off by default).
  - Local file export through Downloads.
  - Form scanner never collects password/hidden field values.

## Test instructions for reviewers
1. Click toolbar icon.
2. Click Capture Page on an HTTP/HTTPS site.
3. Approve site access prompt if shown.
4. Export PNG/JPEG/PDF from popup or workspace.

## Publish status (from GitHub, no manual upload needed)
- v1.0.5 was uploaded and submitted from GitHub Actions on 2026-12-01:
  run `46712757309` (`workflow_dispatch`, `publish=true`).
- Store summary: `uploadState SUCCEEDED`, `uploadedCrxVersion 1.0.5`,
  `publishState PENDING_REVIEW`, `submittedRevision 1.0.5`
  (live `publishedRevision` remains `1.0.4` until review completes).
- CI source: `.github/workflows/chrome-webstore-publish.yml` (v2 Publish API,
  `CWS_SERVICE_ACCOUNT_JSON` repo secret, same publisher/service account as the
  other extensions). Future releases publish the same way: push a `v*` tag with
  matching versions, or dispatch the workflow with `publish=true`.

## Manual dashboard steps (only if the pipeline needs a retry)
1. Open Chrome Web Store Developer Dashboard and select SiteSnap.
2. Check the 1.0.5 submission state under `Package` / `Publishing`.
3. If a re-upload is ever required, upload `sitesnap-cws-upload-v1.0.5.zip`.

## Post-submit smoke checks
1. Install extension from store listing.
2. Validate capture flow and annotation workflow.
3. Validate PNG/JPEG/PDF exports.
4. Confirm permissions/privacy disclosures still match behavior.
