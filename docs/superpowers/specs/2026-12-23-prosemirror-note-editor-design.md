# ProseMirror note editor

## Intent

Replace the desktop rich-text editor with the ProseMirror editor already present in the repository. The target interaction is the one shown in the Feishu recording: a newly created note starts as an empty body paragraph, and a `+` in the left gutter opens an in-document menu for choosing a content block. A persistent formatting toolbar above the note is not part of this interaction.

## Scope

- Only the default desktop rich-text editor is replaced. Markdown code view, plain-text safe mode, Drawnix boards, and plugin editors keep their current paths.
- Note bodies remain Markdown. The editor parses rendered Markdown and serializes changes back to Markdown for the existing save, sync, search, and export paths.
- The first menu covers paragraph, H1-H3, unordered list, ordered list, task list, quote, code block, and horizontal rule.
- Code blocks are edited inline. They have a language selector in the block header and round-trip through fenced Markdown with an info string.
- The existing top formatting toolbar remains absent. Keyboard shortcuts and the existing Joplin formatting commands are routed to ProseMirror where supported.

## Non-goals

- Highlight blocks, columns, synchronized blocks, nested layout blocks, multi-dimensional tables, and block drag-reordering.
- Slash-command search and filtering. Clicking the `+` gutter control is the required entry point.
- Replacing the Markdown code editor.
- Introducing a block-JSON note format.

## Architecture

`NoteBody/ProseMirror/ProseMirror.tsx` is a React adapter around `@joplin/editor/ProseMirror/createEditor`. It constructs the renderer and code-source editor adapters from `NoteBodyEditorProps`, translates editor events into note-save events, and exposes the `NoteBodyEditorRef` API used by NoteEditor.

The menu is layered over the editor's scroll container. A pure `getActiveTopLevelBlock` helper finds the block containing the selection. Selecting a menu item dispatches a normal ProseMirror transaction so the operation participates in undo/redo.

Code blocks use a ProseMirror node view with a non-editable header and an editable `<code>` content DOM. The Markdown fenced-code input is normalized into this node during editor preprocessing; the node serializer emits `language-*` classes so Joplin's HTML-to-Markdown converter restores the fence info string.

## Decisions

- Keep Markdown as the persisted representation. Do not add new note columns or alter sync payloads.
- Keep the existing ProseMirror schema/plugins where they are sound, and fill gaps locally rather than adding another editor framework.
- Treat the menu as block-type conversion for the current top-level block. The horizontal-rule item inserts a rule and a following paragraph.
