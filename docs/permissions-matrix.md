# SiteSnap Permission-to-Feature Matrix

This file maps each declared Chrome extension permission to user-visible features.

## Manifest permissions

| Permission | Why it is needed | User-visible surface |
|---|---|---|
| `activeTab` | Allows temporary access to the currently active tab after a user gesture. | Capture actions from popup/side panel/workspace. |
| `tabs` | Reads active tab metadata (title, URL, tab id/window id) and opens extension pages in tabs. | Context strip, capture targeting, opening editor/workspace/welcome tabs. |
| `storage` | Persists settings and capture session metadata/history. | Settings page, recent capture history, theme/UI preferences. |
| `scripting` | Injects capture script and runs bounded page introspection logic on active tab. | Full-page capture pipeline, macro helpers, form scan support. |
| `sidePanel` | Opens and manages SiteSnap side panel experience. | Side panel launcher/workspace flow. |
| `downloads` | Saves PNG/JPEG/PDF exports to user Downloads. | Export and quick-download actions. |

## Optional host permissions

| Permission | Why it is needed | User-visible surface |
|---|---|---|
| `http://*/*`, `https://*/*` | Host access is requested at capture time for the selected site origin only. | Runtime prompt shown when user starts capture on a site not yet granted. |

## Explicitly not used

- `declarativeNetRequest` is intentionally not declared.
- Persistent `host_permissions` are intentionally not declared.
