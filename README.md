# Notes App - Full-Screen Canvas

A full-screen sticky notes board application with floating toolbars and menu bar.

## Features

### Full-Screen Canvas
- **Full-screen workspace**: Unlimited canvas space for your notes
- **Grid background**: Visual grid for alignment
- **Zoom support**: Zoom in/out with Ctrl++/Ctrl+-

### Floating Dock Windows
- **Draggable toolbars**: Drag any toolbar to reposition
- **Resizable**: Resize toolbars by dragging the bottom-right corner
- **Minimizable**: Click the minimize button to collapse toolbars
- **Closable**: Close toolbars you don't need
- **Persistent positions**: All toolbar positions saved to localStorage
- **Dock Lock**: Lock toolbar positions to prevent accidental moves

### Toolbars
1. **Templates** - Drag note templates onto the canvas
2. **Tools** - Quick actions (Undo, Redo, New Note, Save, Clear)
3. **Layers** - Visual list of all notes with selection

### Menu Bar
- **File**: New, Open, Save, Export/Import JSON, Clear
- **Edit**: Undo, Redo, Cut, Copy, Paste, Delete, Select All
- **View**: Zoom controls, Snap to Grid toggle, Show All Toolbars, Dock Lock
- **Help**: Keyboard shortcuts, About

### Note Features
- **Drag & Drop**: Drag note templates from sidebar onto canvas
- **Image Support**: Drop image files onto notes or canvas to add images
- **Multi-select**: Click notes to select, Shift+Click for multi-select, or use lasso selection
- **Move & Resize**: Drag titlebar to move, drag bottom-right corner to resize
- **Snap & Guides**: Visual guides when aligning notes (toggleable)
- **5 Colors**: Yellow, Pink, Blue, Green, Purple
- **Editable**: Click note body to edit text
- **Layers**: Visual layer list showing all notes
- **Right-Click Menus**: Context menus on board, notes, and templates

### Keyboard Shortcuts
- `Ctrl+N` - New board
- `Ctrl+S` - Save
- `Ctrl+Z` - Undo
- `Ctrl+Y` - Redo
- `Ctrl+X` - Cut
- `Ctrl+C` - Copy
- `Ctrl+V` - Paste
- `Ctrl+A` - Select All
- `Del` / `Backspace` - Delete selected notes
- `Esc` - Deselect all
- `Shift+Click` - Multi-select
- `Ctrl++` - Zoom In
- `Ctrl+-` - Zoom Out
- `Ctrl+0` - Reset Zoom

## Files

- `index.html` - Main HTML file
- `styles.css` - All styles (self-contained)
- `app.js` - All JavaScript (self-contained, no dependencies)

## Usage

1. Open `index.html` in a web browser
2. Drag note templates from the Templates toolbar onto the canvas
3. Click notes to select and edit
4. Use the menu bar or keyboard shortcuts to manage notes
5. Reposition toolbars by dragging their title bars
6. Resize toolbars by dragging the bottom-right corner

## Image Support

- **Drop images on notes**: Drag image files onto any note to add as background
- **Drop images on canvas**: Creates a new note with the image
- **Remove images**: Right-click note → "Remove Image"
- **Image + Text**: Notes with images can still have text overlay

## Context Menus

Right-click anywhere for context menus:
- **Board**: New Note, Paste
- **Notes**: Cut, Copy, Duplicate, Delete, Remove Image, Bring to Front
- **Templates**: Add to Canvas

## Storage

All data is saved to `localStorage`:
- `notes_board` - Board state (notes with images as data URLs)
- `notes_dockPositions` - Toolbar positions and states
- `notes_dockLock` - Dock lock state
- `notes_snapEnabled` - Snap to grid state

## Standalone

This app has **zero dependencies** - no external CSS or JavaScript files required. Everything is self-contained.

## Version

**Version 2.0** - Full-screen canvas with floating toolbars
