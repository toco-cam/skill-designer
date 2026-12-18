# Skill designer
## Product

### Next steps
- [ ] Vision / Mision / Strategie
- [ ] Research

### Notes

#### Adjustment
Redo the modelling logic. A new skill is always started with a start element (Oval/circel) it can not be removed, only renamed. from the the user can add actions or decisions. all new elements are automatically connected. 


#### Adjustments
New glossary term element which can be an acition, a decision or a start / end element. Use shapes typical for decision tree digramms. I think Oval for start / end, diamond for decision and box for action. The diagram always is top down and autolayouted. The user should have a flow. Define start, than action or decision. if a decision allow serveral actions as results. from an action it is possible to draw a loop to an action or decision. The term connection is not needed.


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
- [ ] Run retro
- [x] Context in Copilot
- [ ] Define Process
- [x] Make skills availble


### Notes

#### Workflow
1. Create a repository and run `/setup-matt-pocock-skills` once.
2. Run `/grill-with-docs` to clarify what you want to build.
3. For a manageable project, use `/implement`. For a large, unclear project, start with `/wayfinder`, then `/to-spec` and `/to-tickets`.
