# Skill designer
## Product

### Next steps
- [ ] Vision / Mision / Strategie
- [ ] Research

### Notes

#### Adjustment
Redo the modelling logic. A new skill is always started with a start element (Oval/circel) it can not be removed, only renamed. from the the user can add actions or decisions. all new elements are automatically connected. 


#### Adjustments
New glossary term element which can be an acition, a decision or a start / end element. Use shapes typical for decision tree digramms. I think Oval for start / end, diamond for decision and box for action. The diagram always is top down and autolayouted. The user should have a flow. Define start, than action or decision. if a decision allow serveral actions as results. The term connection is not needed.


#### Idea
Build a skill designer based on decision trees. Skill seem like easy flow logic processes with a start, action steps and decisions. The logic seems pretty simple. I want to use the prover of visual diagrams to make understanding and building them easier. Mermaid seems like a good standard to visualize decission trees with lots of tooling available. For new skills it should be easible conntrolable, similar to excalidraw where you can use key strokes to control the diagramm. The details should be exist behind the steps of the decision diagram.


## Run the designer

The designer is a static page with no build step. It uses JavaScript modules, so it needs a local server. For one file that opens without a server, see [Release](#release). From the repository root, run:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser.

### Keys

| Key | Action |
|-----|--------|
| `↓` | Go to the next step, or add one |
| `←` `→` | Go to the next option, or add one (the parent becomes a decision) |
| `↑` | Go back to the previous step |
| `Enter` | Edit the name. `Enter` or `Esc` saves it |
| `Tab` | Edit the caption of the line into the element. Click a line to do the same |
| `T` | Change the type: action, decision, end |
| `Del` | Delete the element. Its next steps move up |
| `⌘I` | Insert a new action below the element |
| `⌘X` `⌘C` `⌘V` | Cut, copy, paste the element and all elements below it |
| `⌘Z` | Undo |

An element name that starts with `#`, for example `#Check input`, is a link to the heading "Check input" in the same Obsidian note. The Mermaid code then gives the element the `internal-link` class, and Obsidian opens the heading on a click.

The **Mermaid + Markdown** sidebar shows the whole note as one file: the Mermaid code block, then one heading per link element, in flow order. A link name such as `#Check input` gives the heading `## Check input`, with a field for the details of that step. **Copy for Obsidian** copies the whole file.

The **Mermaid** sidebar on the right shows the diagram as Mermaid code. You can edit the code, and the diagram follows. **Copy for Obsidian** copies the code as a Mermaid code block.

### Code

| File | Content |
|------|---------|
| `index.html` | The page |
| `src/model.js` | The diagram model, the layout, and the Mermaid export and import |
| `src/history.js` | Undo |
| `src/view.js` | Rendering and keyboard handling |
| `src/styles.css` | Styles, with a dark mode that follows the OS |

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

A release is one self-contained file, `skill-designer.html`, attached to a [GitHub release](https://github.com/toco-cam/skill-designer/releases). Run `npm run build` to make it locally in `dist/`. See [docs/release.md](docs/release.md) for the full process.
