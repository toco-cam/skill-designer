# Skill designer

A keyboard-first modeler for skills: processes that guide an AI agent through actions and decisions. You build a skill as a decision tree, and you get Mermaid code and an Obsidian note from it.

**Open the designer:** https://toco-cam.github.io/skill-designer/

## Idea

A skill is a simple flow: a start, action steps and decisions. A visual diagram makes a skill easier to understand and to build. Mermaid is a good standard for decision trees, with a lot of tools that can show it. Like in Excalidraw, you control the diagram with keys. The details of each step are kept behind the steps of the diagram.

## Features

### Diagram

- A new diagram has one **Start** element. You cannot delete Start, but you can rename it.
- There are three more element types: **action** (box), **decision** (hexagon) and **end** (circle with a thick border).
- The diagram is a tree. Each element has one previous element. An action has one next step, a decision has one or more options, and an end has no next step.
- The layout is automatic, top down and left aligned.
- You can add a caption to each line, for example "yes" or "no" after a decision.
- The colors follow the light or dark mode of the operating system.

### Keys

| Key | Action |
|-----|--------|
| `↓` | Go to the next step, or add one |
| `←` `→` | Go to the next option, or add one. The parent becomes a decision |
| `↑` | Go back to the previous step |
| `Enter` | Edit the name. `Enter` or `Esc` saves it |
| `Tab` | Edit the caption of the line into the element. A click on a line does the same |
| `T` | Change the type: action, decision, end |
| `Del` | Delete the element. Its next steps move up |
| `⌘I` | Insert a new action below the element |
| `⌘X` `⌘C` `⌘V` | Cut, copy, paste the element and all elements below it |
| `⌘Z` | Undo |

The **Shortcuts** button in the top bar shows this list. When a key cannot do its action, a hint in the top bar tells you why. The **New diagram** button starts again with only Start. `⌘Z` brings the old diagram back.

### Links to headings

An element name that starts with `#`, for example `#Check input`, is a link to the heading "Check input" in the same Obsidian note. The Mermaid code gives the element the `internal-link` class, and Obsidian opens the heading on a click.

### Sidebars

Both sidebars are on the right. They are closed at the start. A click on a sidebar opens or closes it.

- **Mermaid + Markdown**: the whole Obsidian note as one file. The file has the Mermaid code block, then one heading per link element, in flow order. Each heading has a field for the details of that step. **Copy for Obsidian** copies the whole file.
- **Mermaid**: the diagram as Mermaid code. You can edit the code, and the diagram follows. An error message shows when the code is not valid. **Copy for Obsidian** copies only the Mermaid code block.

### Limits

- The diagram is not saved. A reload of the page starts a new diagram. To keep a diagram, copy it to Obsidian.
- Paths cannot join, and loops are not possible.

## Run locally

The page uses JavaScript modules, so it needs a local server. From the repository root, run:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser.

## Code

| File | Content |
|------|---------|
| `index.html` | The page |
| `src/model.js` | The diagram model, the layout, the Mermaid export and import, and the Markdown note |
| `src/history.js` | Undo |
| `src/view.js` | Rendering, keys, sidebars and buttons |
| `src/styles.css` | Styles, with a dark mode that follows the OS |
| `scripts/build.js` | Release build: one self-contained HTML file |

## Test

Run the unit tests:

```bash
npm install
npm test
```

Run the browser tests:

```bash
npx playwright install chromium
npm run test:browser
```

The browser tests start a local server on port 4173 and need Python 3.

## Release

`npm run build` makes one self-contained file, `dist/skill-designer.html`. It opens from the file system with no server.

- Each push to `main` publishes the file on [GitHub Pages](https://toco-cam.github.io/skill-designer/).
- A version tag `vX.Y.Z` attaches the file to a [GitHub release](https://github.com/toco-cam/skill-designer/releases).

See [docs/release.md](docs/release.md) for the full process.

## Next steps

- [ ] Vision, mission and strategy
- [ ] Research
