# Chrome Web Store Submission Checklist (SiteSnap)

## Package readiness

- [ ] Run `npm run build` and confirm manifest hardening check passes.
- [ ] Run `npm run test` and confirm tests pass.
- [ ] Upload only the `dist/` package content.

## Listing tab

- [ ] Use summary/description from `docs/webstore-listing.md` (or equivalent final copy).
- [ ] Upload extension icon set from build output (`dist/icons/*`).
- [ ] Upload screenshots:
  - `screenshots/active-screenshot.png` (`640x400`)
  - `screenshots/finished-screenshot.png` (`640x400`)
- [ ] Upload small promotional image:
  - `promo-440-280.png` (`440x280`)

## Privacy tab

- [ ] Link privacy policy URL:
  - `https://github.com/ambicuity/sitesnap/blob/main/PRIVACY_POLICY.md`
- [ ] Ensure privacy answers match actual behavior:
  - Runtime per-site host access request.
  - Local storage of capture/settings metadata.
  - Optional persisted history (off by default).
  - Local file export through Downloads.

## Distribution tab

- [ ] Visibility set to `Public`.
- [ ] Regions selected as intended.
- [ ] No paid/restricted credentials required for core review.

## Optional test instructions

- [ ] If reviewers need special context, add a short flow:
  1. Click toolbar icon.
  2. Click Capture Page on an HTTP/HTTPS site.
  3. Approve site access prompt if shown.
  4. Export PNG/JPEG/PDF from popup or workspace.
