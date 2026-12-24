# Dewquill visual system

This document is the working design brief for the Dewquill desktop UI refresh. It records the direction chosen after the 2026-12-16 review, plus the product decisions that shape it.

## Direction: Grove

Dewquill is a local-first notebook with a cloud drive. The interface should feel like a calm, well-kept desk: crisp white working surfaces, deep evergreen ink, a restrained pale-green navigation layer, and a single citron accent that appears almost exclusively in illustrations. The memorable element is the illustration system, not a wall of cards. Everything around it stays quiet.

Our references are the product itself (evergreen notebooks, local files that can also live in the cloud) and the existing Joplin desktop density. We are not importing the coral/cream language of 毛球在家, not turning the app into a dark neon tool, and not introducing glass, glow or gradient decoration.

Chosen character: calm, tactile, deliberate. Friendly without being cute. Compact without being cramped.

## Palette

Light and dark are both first-class. The two default themes carry the brand; the other built-in themes remain available.

| Role | Light | Dark | Notes |
| --- | --- | --- | --- |
| Working surface | `#FFFFFF` | `#0E1411` | Main editor and reading area |
| Navigation / sidebar | `#F4F7F3` | `#111814` | Sidebar background |
| Muted surface | `#F5F8F4` | `#151D18` | Secondary surfaces, inputs, chips |
| Ink | `#1B2620` | `#E9EFEA` | Primary text |
| Secondary text | `#56665C` | `#B0BDB4` | Supporting text |
| Faded text | `#5E6C62` | `#98A69C` | Metadata, disabled-adjacent copy; remains legible on hover and selected surfaces |
| Primary | `#0F5E4B` | `#86D5B7` | Buttons, focus, links, emphasis |
| Primary soft | `#DDEFE5` | `#1C3A2F` | Selected rows, soft fills |
| Selected | `#E2F1E9` | `#1C3A2F` | Selection layers |
| Divider | `#DEE6DF` | `#2A352E` | Hairlines |
| Citron accent | `#DFEA84` | `#D9E770` | Illustration accent only |
| Error | `#C53E33` | `#F08C81` | Error text |
| Warning | `#8F5609` | `#E3B768` | Warning text |
| Success | `#1F7A54` | `#8ED8B4` | Success text |

The palettes intentionally reuse Joplin's semantic theme slots (`backgroundColor*`, `color*`, `selectedColor*`, `urlColor`, `highlightedColor`, etc.) rather than adding a parallel colour API. Light and dark are implemented in `packages/lib/themes/light.ts` and `dark.ts`.

### Theme selection

- A fresh profile starts on the Light theme. Matching the operating system is an explicit opt-in, not the initial default.
- Settings → Appearance shows every built-in theme as a preview tile, grouped into light and dark themes. The tiles use each theme's own surface, sidebar, text, faded-text and accent colours so the choice can be made by sight.
- Alongside the core Light and Dark themes, the common presets are GitHub Light, GitHub Dark, One Dark, Catppuccin Latte, Catppuccin Mocha and Tokyo Night. The original Solarised, Nord, Dracula, Aritim Dark and OLED Dark themes remain available.
- Selection is shown with a border, a stronger name and a check mark; the whole tile is a hit target with a visible keyboard focus ring. The radio inputs expose the theme name to assistive technology.
- Enabling "Automatically switch theme to match system theme" keeps the existing preferred-light and preferred-dark controls and hides the fixed-theme picker.

Rules:

- Semantic colours (error / warning / success) are for state only.
- No new decorative colour values in feature SCSS; use theme variables or the documented illustration palette.
- White text on primary and text on error surfaces must be measured, not assumed.

## Typography

CJK text is the primary reading experience, so the system UI stack remains the body face: `-apple-system`, `Segoe UI`, PingFang SC, Microsoft YaHei, Noto Sans CJK SC, then generic sans. This is a deliberate choice for native rendering and reliable Chinese metrics across macOS and Windows. We do not add a font file in this pass.

All application-interface titles use one title face: `Avenir Next` for Latin, with `PingFang SC` for Chinese and platform fallbacks (`Avenir`, `Segoe UI Variable Display`, `Segoe UI`, `Hiragino Sans GB`, `Microsoft YaHei`, `Noto Sans CJK SC`, generic sans). The face is declared as `--joplins-font-title` and mirrored by `titleFontFamily` in `packages/lib/theme.ts`, so page, dialog and note-title surfaces cannot drift apart.

| Token | Size | Use |
| --- | --- | --- |
| title | 24px / 700 | Every page-level UI title: Home, Cloud breadcrumb, note title, dialog titles, special screen titles |
| section | 16px / 600 | Section headings: recently accessed, settings group headers, empty-state titles |
| lead | 22px / 600 | The first recent note on Home |
| row title | 14px / 600 | Secondary recent-note rows |
| body | 13px | Default UI text |
| meta | 12px | Dates, locations, helper copy |

Page and dialog titles share the title token, weight, line height and letter spacing. Section headings share the section token. Sidebar "Notebooks"/"Tags" group labels use the same title face at 12px/600 because they are group labels, not page titles. Note-body headings (H1–H6 inside Markdown or rich-text content) remain document content and use note styles rather than this UI title system. Headings use balanced wrapping and slightly tightened tracking on Latin text; dates and counts use tabular numerals. Long names always ellipsize before they squeeze metadata.

## Shape and spacing

- Radii: 8px for controls (buttons, inputs, chips), 12px for cards and list bands, 16px for large illustration/stage areas, 999px for pills.
- Spacing: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40. Row rhythm uses the existing 30px compact density; primary navigation may use 34–36px for comfort.
- Separators do the work that shadows used to do. No standard soft-grey shadow under every card.
- Hover surfaces use theme hover colours. Active/pressed states must be stronger than hover, never lighter.
- Shared controls, floating menus and dialogs use the same radius tokens. Dialogs use a quiet theme-derived shadow and a divider instead of the legacy heavy drop shadow.

## Icons

The main navigation, tree and object icons use an original Dewquill line family in `packages/app-desktop/gui/joplinsIcons.tsx`. Generic command, menu and utility actions (import, refresh, retry, error, spinner and similar) continue to use the existing Font Awesome 5 bundle; no icon dependency is added.

- Grid: 20×20 view box, 1.7px rounded strokes, `currentColor`, with filled details limited to tiny leaf, bookmark and dot accents. Outline is the default navigation language, not a mix of solid and regular glyphs.
- One icon per concept. Home is a gabled house with a small leaf; cloud drive is a cloud with page lines; notebooks group is an open book; notebook folders are a closed journal with bookmark; trash is a rounded bin; tags are an angled tag; cloud files are a page with a cloud mark; local notes are a page with bookmark and lines; todos use a rounded checkbox; new-folder, plus, collapse/expand, tree chevrons and the preview eye each have a custom glyph.
- Sizes are tokenized: `--joplins-icon-nav` 20px, `--joplins-icon-section` 17px, `--joplins-icon-tree` 17px, `--joplins-icon-action` 20px, `--joplins-icon-control` 16px, `--joplins-icon-meta` 15px.
- One expand/collapse language: tree rows toggle without a separate caret column, and expose their state with `aria-expanded`.
- No decorative icon tiles. Icons sit on the text baseline and share a column with their labels.
- Every icon-only control needs an accessible name and tooltip; the custom SVG glyphs themselves are `aria-hidden` and follow `currentColor`. Keyboard focus uses the global focus ring.
- Selected rows colour their custom icon with the primary colour; unchanged controls keep the inherited ink colour.

## Illustration

The brand asset for this phase is a small original illustration family, not a new app icon or wordmark:

- Medium: flat cut-paper shapes with deep green outlines, pale mint fills, white paper, and one citron element. No gradients, no glow, no shadows, no faces, no mascots, no stock-library art.
- Home empty state: stacked notebook pages with a folded corner, a bookmark tab and a small citron stem/leaf — knowledge that is alive.
- Cloud empty state: a soft cloud form holding two small file sheets, with a dotted (but non-decorative) trail from a paper tab to the cloud. It should read as “the place where files live”.
- Both illustrations have a light and a dark version derived from the theme appearance. They are decorative (`aria-hidden`) because the adjacent text and actions carry the meaning.
- Illustration palette (light / dark): ink `#1B2620` / `#C7E4D5`, primary `#0F5E4B` / `#86D5B7`, paper `#FFFFFF` / `#121B16`, soft `#DDEFE5` / `#1C3A2F`, soft alt `#F2F9F5` / `#14231C`, detail `#B1BFB5` / `#405448`, citron `#DFEA84` / `#D9E770`.
- The illustrations appear only in genuine empty states. They are not repeated as page headers or card backgrounds.
- Any future extension (app icon, wordmark, onboarding art) should stay within this flat, geometric, paper-and-cloud vocabulary.

## Layout principles

1. Content is the hero. Navigation and actions are quiet, compact and clearly tertiary.
2. One bold element per view. Usually that is the illustration (empty states) or the content itself (notes, file list). Do not compete with it using icon tiles or gradients.
3. Use the available window width intentionally. Home is a composed column; the cloud list is a calm full-bleed table with aligned metadata. Avoid content pinned to the top-left with a large accidental void.
4. Reduce repeated chrome. The cloud page should say “cloud drive” once in the sidebar, once in its breadcrumb/navigation, and not repeat a separate title, root label and breadcrumb all saying the same thing.
5. Keep surfaces flat. Borders, spacing and type hierarchy create grouping; cards are not the default answer.
6. No uppercase eyebrow labels, no middle-dot metadata chains, no “WORD — fragment” labels, no monospace labels.

## Screen decisions

### Sidebar

- The folder tree starts directly with the “Notes” folder — there is no separate “Notebooks” section header. The new-note and new-folder actions sit at the end of the “Notes” row.
- The sidebar has no visible expand/collapse carets. Selecting a collapsed folder expands it, and clicking the active expanded folder collapses it.
- Cloud drive and Trash start collapsed; Notes starts expanded. Expanding a folder still loads its notes lazily.
- Expanded Cloud drive rows use the same child inset and icon column as the local note tree.
- Keep the 30px tree density, but make navigation toggles at least 24×24 hit areas.
- Keep the dual listing: the same file may appear under Cloud drive and under the local notebook. That is intentional. Local notes use the Dewquill note glyph; cloud files use the Dewquill cloud-file glyph.
- Selected states stay clear; hover is visibly different from selection and never competes with the current note. Selection is expressed by the fill plus the primary-coloured icon; do not add a second accent bar.
- Keep the note-count contrast fix.

### Home

- Centered 800px content column with a clear page header; actions in the header use the shared primary/secondary button system.
- Replace the two large icon-tile cards with compact, labelled actions. When the list is empty, the empty state supplies the primary call to action with the illustration.
- Recent notes become the main body. The first note is the content lead: 22px title, a two-line plain-text excerpt and relative time. The remaining notes use 14px titles, with notebook and relative time as quiet metadata on a second line. Full timestamps stay available as tooltips, and the repeated note icon is removed.
- Loading is a visible status, errors have a retry, and creating/importing shows a busy state.
- When there are no recent notes, the empty state uses the original illustration and says so plainly.

### Settings

- The settings rail uses the Dewquill line family for every section icon. It is a stable 240px column with a heading, search field and one top-level row per section; settings that were previously indented as children of the removed sync section are no longer indented.
- Each settings page is a single scrolling column, max 960px wide, with the shared 24/700 page title and the existing section description directly below it. The page background is the working surface; the rail keeps the sage navigation surface and a divider.
- Settings rows use a two-column grid: label and helper text on the left, control on the right. Helper text appears once, under its label, rather than below every sub-field. At narrow widths the row collapses to one column.
- Inputs, selects and buttons share the 8px control radius and the 30px control height. Focused text inputs and selects use the focus outline because the global rule intentionally suppresses outlines on text inputs.
- "Show Advanced Settings" is a quiet disclosure row using the shared chevron icons; it becomes "Hide Advanced Settings" when open. The footer carries one primary action (OK), with Apply as secondary and Back on the opposite side.
- The general page's storage-location path belongs to its page description. Chinese copy now says that notes remain in the trash for the configured period, and the settings search placeholder is translated instead of falling back to English.

### Cloud drive

- A compact breadcrumb header replaces the title + root label + breadcrumb stack. “Up one level” lives beside the breadcrumb.
- Refresh becomes a quiet icon button (with tooltip); New folder stays the primary action.
- Remove the permanently visible footer hint; put the drag-to-move hint on the row tooltip/context as needed.
- File rows get an explicit preview action that is reachable by keyboard; double-click can remain as a shortcut.
- Empty, loading and error states use the same illustration/typography system, with a retry action where appropriate.

### Note editor and preview

- Opening a note defaults to edit mode, following Feishu/Notion style expectations; preview remains a one-click read-only mode. The preference for the chosen pane still wins once the user explicitly switches.
- The Preview/Edit mode controls use a clearly active treatment; active must be stronger than hover.
- The separate read-only preview window stays separate, but its content uses the main note viewer's renderer and reading typography/settings (viewer font family, note style, theme, custom CSS). It must not ship a second independent reading style.
- Complete HTML files are shown as authored, with their own styles left intact; they are the one intentional exception to theme-injected reading styles.
- The note title uses the same page-title face, size and weight as Home, Cloud and dialog titles; the note header date uses the same formatter as Home and Cloud.
- The default editor paper column is 720px. The title, context bar, tags, editor body and preview share the same centred measure and left edge, including when the width is changed. Setting the width to 0 remains the explicit full-width override.
- The title face, metadata and status bar follow that shared column rather than floating at opposite edges of a wide window.

## Reading mode decision

The workspace opens notes in edit mode by default. This matches the behaviour users expect from Feishu Docs and similar editors: the document is ready to be edited. A toolbar control switches to a focused read-only preview, and the choice is remembered when the user explicitly changes it. Legacy split-pane settings are normalised to the editor pane rather than the viewer pane.

## Accessibility and verification floor

- 24×24 minimum hit areas (WCAG 2.2 AA), with 44px encouraged for primary navigation.
- Text contrast ≥ 4.5:1 for body, ≥ 3:1 for large text and UI components.
- Loading, empty, error and no-data states exist for every async surface; errors explain what happened and offer a way forward.
- Keyboard pathway for file preview; visible focus; reduced-motion respected.
- Light and dark themes both screenshot-reviewed. Other built-in themes should at least not regress via theme variables.

## Anti-patterns

We avoid: cream + high-contrast serif + terracotta; near-black + neon; newspaper hairlines with zero radius; the identical rounded-card kit; gradient washes; icon-tile decoration; uppercase eyebrows; monospace micro labels; middle-dot metadata; and status colours used as decoration.

## Product decisions recorded

- The sidebar tree replaces the note list panel.
- A local file may also be uploaded to the cloud; seeing the same file in both places is expected, not a defect.
- Default reading mode is edit mode.
- The read-only preview stays a separate window and reuses the main editor reading styles.
- Original illustrations are introduced for the Home and Cloud empty states.
- Main navigation, tree and object icons use the bespoke Dewquill line family; Font Awesome remains for generic command and utility actions.
- Application-interface titles share one title face, one weight and one size per level (page 24/700, section 16/600); note-body headings remain document content.
- The sidebar tree has no visible disclosure carets and no “Notebooks” heading above “Notes”. Cloud drive and Trash start collapsed; Notes starts expanded.

## App icon

The app mark is the Quill Nib: an ivory dewdrop on a matcha-green (`#91AC47`) rounded tile, with a nib slit ending in a golden dew hole (`#FDCE6F`) and curved feather-barb cuts on the right. The vector master is `Assets/DewquillIcon.svg`; the platform exports live in `Assets/macOs.icns`, `Assets/ImageSources/Joplin.ico`, `Assets/LinuxIcons/`, and `packages/app-desktop/build/icons/`. This brand mark is separate from the in-app line icon family.
