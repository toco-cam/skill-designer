# Skill designer
## Product

### Next steps
- [ ] Vision / Mision / Strategie
- [ ] Research

### Notes

#### Idea
Build a skill designer based on decision trees. Skill seem like easy flow logic processes with a start, action steps, decisions and loops. The logic seems pretty simple. I want to use the prover of visual diagrams to make understanding and building them easier. Mermaid seems like a good standard to visualize decission trees with lots of tooling available. For new skills it should be easible conntrolable, similar to excalidraw where you can use key strokes to control the diagramm. The details should be exist behind the steps of the decision diagram.


## Run the designer

The app is a static site and needs no build step. From the repository root, run:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in a browser. Projects autosave in that browser.
Use **Export JSON** for the editable project, **Export Mermaid** for a diagram,
or **Export Markdown** for a validated skill that an agent can execute.

Run the flow-model tests with:

```bash
npm install
npm test
```

Run the browser acceptance tests with:

```bash
npx playwright install chromium
npm run test:browser
```

The browser suite starts a local server on port 4173 and requires Python 3.


## Development Process


### Next steps
- [ ] Define Process
- [x] Make skills availble


### Notes

#### Workflow
1. Create a repository and run `/setup-matt-pocock-skills` once.
2. Run `/grill-with-docs` to clarify what you want to build.
3. For a manageable project, use `/implement`. For a large, unclear project, start with `/wayfinder`, then `/to-spec` and `/to-tickets`.
