# ProseMirror Note Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the desktop rich-text editor with ProseMirror and provide the in-document `+` block menu and inline code-block language control.

**Architecture:** Add a React adapter around the existing `@joplin/editor/ProseMirror/createEditor`, fix code-block parsing/serialization in that editor, add block-command helpers and tests, then switch the default NoteEditor path. Keep note bodies as Markdown.

**Tech Stack:** React, TypeScript, ProseMirror, Jest, SCSS.

**Spec:** `docs/superpowers/specs/2026-12-23-prosemirror-note-editor-design.md`

## Global Constraints

- Tabs for indentation; single quotes for strings.
- No inline styles in new UI; use SCSS files and `--joplin-*`/`--joplins-*` theme variables.
- Do not modify note storage, sync, or export formats.
- Do not change unrelated existing working-tree changes.
- Every new behavior gets a failing test first and a passing run afterward.

## Review Focus

- Empty note body: it must contain an editable paragraph and serialize to an empty body, not to a blank paragraph.
- Existing fenced code block: opening it must not show the source-edit dialog, and changing its language must not lose the code or fence info.
- Markdown round-trip after a block-menu conversion: headings, lists, quotes, rules, and code fences must serialize correctly.
- Switch notes while a save is pending: the editor must return the current note's latest Markdown, not the previous note's.
- Menu while focus is outside the editor: the `+` control and popup must close/hide without stealing focus.

### Task 1: Native fenced code blocks

**Files:**
- Modify: `packages/editor/ProseMirror/schema.ts`
- Modify: `packages/editor/ProseMirror/utils/preprocessEditorInput.ts`
- Modify: `packages/editor/ProseMirror/plugins/originalMarkupPlugin.ts`
- Test: `packages/editor/ProseMirror/utils/preprocessEditorInput.test.ts`
- Test: `packages/editor/ProseMirror/plugins/originalMarkupPlugin.test.ts`

**Interfaces:**
- Produces a `pre_block` node with `attrs.language: string`, edited inline as text.
- Produces a plain HTML round-trip `pre > code.language-<id>` that `HtmlToMd` converts back to a fenced block.

- [ ] **Step 1: Write failing tests** for converting a `.joplin-editable` fenced-code container to a `pre_block` with language `go`, and for serializing a changed `pre_block` back to a Go fence.
- [ ] **Step 2: Run the focused Jest tests** and confirm they fail because the node has no language attribute/parse conversion.
- [ ] **Step 3: Implement** the preprocess conversion, parse rule, serializer class, and empty-doc paragraph guard in `createEditor.ts`.
- [ ] **Step 4: Re-run the focused tests** and confirm PASS.

### Task 2: Block menu transactions

**Files:**
- Create: `packages/editor/ProseMirror/blockMenu.ts`
- Test: `packages/editor/ProseMirror/blockMenu.test.ts`
- Modify: `packages/editor/ProseMirror/createEditor.ts` (expose `getView` and `getMarkup`)

**Interfaces:**
- Produces `getActiveTopLevelBlock(state)` returning `{ from, to, node }|null`.
- Produces `applyBlockMenuItem(view, id)` accepting `plusMenuIds` (`paragraph`, `heading1`, `heading2`, `heading3`, `bulletList`, `orderedList`, `checkList`, `blockquote`, `codeBlock`, `horizontalRule`) and dispatching a transaction.

- [ ] **Step 1: Write failing tests** for paragraph→H2, H2→H1, paragraph→code block with language, list conversion, quote, and rule insertion.
- [ ] **Step 2: Run tests** and confirm the module/API is missing.
- [ ] **Step 3: Implement** pure block-command helpers with schema-aware handling of nested list text blocks.
- [ ] **Step 4: Run tests** and confirm PASS.

### Task 3: Code-block node view

**Files:**
- Create: `packages/editor/ProseMirror/plugins/codeBlockPlugin.ts`
- Test: `packages/editor/ProseMirror/plugins/codeBlockPlugin.test.ts`
- Modify: `packages/editor/ProseMirror/createEditor.ts`

**Interfaces:**
- Adds `codeBlockPlugin()` to the editor plugin list.
- Node view renders a read-only header with a language `<select>`, and the editable code content below.
- Changing the select dispatches `setNodeAttribute(..., 'language', value)`.
- Loading an existing code block displays its language; empty language is “Plain Text”.

- [ ] **Step 1: Write failing test** that mounts a code block node view, checks the select exists and its value, and changes the value to `go`.
- [ ] **Step 2: Run test** and confirm the missing plugin fails.
- [ ] **Step 3: Implement** the node view and register the plugin.
- [ ] **Step 4: Run test** and confirm state has `attrs.language === 'go'`.

### Task 4: React adapter and in-document menu

**Files:**
- Create: `packages/app-desktop/gui/NoteEditor/NoteBody/ProseMirror/ProseMirror.tsx`
- Create: `packages/app-desktop/gui/NoteEditor/NoteBody/ProseMirror/style.scss`
- Test: `packages/app-desktop/gui/NoteEditor/NoteBody/ProseMirror/ProseMirror.test.tsx`
- Modify: `packages/app-desktop/style.scss` (or NoteEditor/style.scss) to include the component stylesheet.

**Interfaces:**
- Component accepts `NoteBodyEditorProps` and forwards `NoteBodyEditorRef`.
- `content()` returns the latest Markdown from `createEditor().getMarkup()`.
- `execCommand` routes existing Joplin commands (`textBold`, `textItalic`, `textHeading1-3`, list commands, `textCodeBlock`, `textHorizontalRule`, `textTable`, `editor.focus`, `insertText`) to ProseMirror.
- Shows an active-block `+` button in the left gutter, opens a menu anchored beside it, and closes it on Escape, outside click, or after choosing an item.
- Calls `onChange({ changeId: null, content })` on each content change; avoids reloading the editor when the prop echo equals its own latest value.

- [ ] **Step 1: Write failing tests** for the active-block menu state and the command mapping (pure helper).
- [ ] **Step 2: Run tests** and confirm absence.
- [ ] **Step 3: Implement** the adapter, renderer/code-editor bridges, save event mapping, menu, empty-body placeholder, and SCSS.
- [ ] **Step 4: Run tests** and confirm PASS.

### Task 5: Switch the default editor and verify

**Files:**
- Modify: `packages/app-desktop/gui/NoteEditor/utils/types.ts`
- Modify: `packages/app-desktop/gui/NoteEditor/NoteEditor.tsx`

- [ ] **Step 1: Add** `NoteBodyEditorType.ProseMirror`, render it for the non-code-view rich-text path, and stop rendering HugeRTE by default.
- [ ] **Step 2: Run** `corepack yarn workspace @joplin/editor test --runInBand ProseMirror` and `corepack yarn workspace @joplin/app-desktop test --runInBand NoteEditor`.
- [ ] **Step 3: Run** `corepack yarn workspace @joplin/app-desktop tsc --noEmit` and `corepack yarn workspace @joplin/editor tsc --noEmit`.
- [ ] **Step 4: Build** the desktop app and manually inspect a new note, the `+` menu, heading insertion, code block language switching, and switching notes.
