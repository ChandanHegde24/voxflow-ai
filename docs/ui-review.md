# VoxFlow AI UI review

Review scope: dashboard, typography and spacing, navigation, live recording, microphone controls, waveform, history, transcript editor, loading/error/empty states, mobile layout, accessibility, and light/dark themes.

## Improvements made

- Added a shared set of surface, border, text, accent, and radius tokens, and expanded the light theme so more existing controls and state colors stay legible.
- Added consistent keyboard focus rings, reduced-motion handling, native font inheritance for controls, and tap highlight cleanup.
- Changed the header page label to a non-heading so each route can keep one main page heading. Removed the duplicate recording CTA from the dashboard.
- Added a responsive card presentation for history rows on narrow screens while retaining the semantic table for assistive technology and wider layouts.
- Added retryable request-failure content to dashboard metrics, recent history, language totals, and the history table. Failed fetches no longer appear as an empty library.
- Replaced changing metric values during fetch with announced skeleton placeholders.
- Added polite live announcements for recording state changes and hid the decorative status light from screen readers.
- Captured actual running-app screenshots in [screenshots/](../screenshots/): dark and light dashboard states plus the ready-to-record workspace. The README links to them.

## Review by area

| Area | Result |
| --- | --- |
| Dashboard layout | Clear page introduction, metrics, recent activity, and language summary. Loading and failure states are more explicit. |
| Typography and spacing | Existing Inter/system stack retained; tokenized color and control sizing is more consistent. |
| Sidebar and navigation | Existing icon navigation retained; mobile drawer remains available and now has focus-visible styling. |
| Live transcription | Microphone setup, language, title, waveform, connection, transcript, and controls remain grouped in a clear hierarchy. |
| Recording controls | Existing start, pause/resume, finish, and cancel behavior is retained; recording state is announced and visually distinct. |
| Waveform | Existing microphone-driven visualization retained with its accessible state label. Reduced-motion preferences are honored globally. |
| History table | Retryable failures and narrow-screen card rows added. Existing search, language filter, sort, pagination, edit, and delete actions remain. |
| Transcript editor | Existing edit, save, copy, TXT, and print/PDF actions retained. |
| Loading, error, and empty states | Dashboard metrics use skeletons; errors no longer masquerade as empty history; genuine no-record states remain descriptive. |
| Mobile responsiveness | Main content remains single-column at narrow widths; history rows can be scanned without a wide horizontal table. |
| Accessibility | One route-level H1, visible keyboard focus, status announcements, and reduced-motion support added. |
| Themes | Dark and light screenshots captured. Light-mode surface, text, border, accent, and feedback colors have broader coverage. |

## Remaining issues

- The backend was not running during screenshot capture. Dashboard stats and history requests therefore show the real API connection error; screenshots cannot demonstrate populated user records.
- The history row layout and transcript editor were not visually verified with real saved records because no account data was available. The WebSocket and microphone permission flow also needs a real browser/device session.
- The confirmation dialog restores focus and closes on Escape, but does not yet trap keyboard focus inside the dialog.
- Theme support still adapts existing utility classes with CSS selectors. A future component pass should replace those overrides with direct semantic token usage to reduce theme drift.
- A narrow viewport screenshot was captured, but dedicated device and browser testing across mobile breakpoints remains outstanding.
