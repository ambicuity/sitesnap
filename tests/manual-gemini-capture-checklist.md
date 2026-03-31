# Manual Gemini Capture Checklist

Date: __________________
Tester: ________________

## Inputs

- Reference extension: reference extension
- Candidate extension: SiteSnap (`dist/` build from this branch)
- Target pages:
  - Real Gemini chat page with long thread
  - Local fixture: `tests/fixtures/gemini-like-scroll.html`

## Pass / Fail Checks

1. Full viewport framing is retained top-to-bottom in final stitched output.
2. Sticky composer is not stamped repeatedly through the body of the capture.
3. Floating controls (mic/send/quick actions) are not repeated across stitched rows.
4. Top, middle, and bottom regions show continuous content with no large seams/gaps.
5. Captured bottom reaches actual content end (no premature stop while scroll depth remains).

## Evidence

- Before image path: __________________
- After image path: __________________
- Notes: __________________
