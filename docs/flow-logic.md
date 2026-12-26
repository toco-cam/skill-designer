# Flow logic

Status: draft. This document defines how a Flow in a Skill must work. It is the reference for the editor, the validation, and the Mermaid export. Terms are defined in `GLOSSARY.md`.

## Elements

| Element | Shape | Mermaid syntax | Incoming paths | Outgoing paths |
|---------|-------|----------------|----------------|----------------|
| Start | Oval, start color | `id(["label"])` | 0 | Exactly 1, to an Action or a Decision |
| Action | Box | `id["label"]` | 1 or more | Exactly 1 |
| Decision | Diamond | `id{"label"}` | 1 or more | 2 or more, each with a Decision outcome |
| End | Oval, end color | `id(["label"])` | 1 or more, from an Action or a Decision | 0 |

Start and End have the same shape and different colors. The Mermaid export sets the colors with these lines:

```text
classDef startEl fill:#d1fadf,stroke:#039855
classDef endEl fill:#e4e7ec,stroke:#475467
class <start id> startEl
class <end id 1>,<end id 2> endEl
```

Each Element has a label. The details are behind the Element and do not show in the diagram:

- Action: instructions for the Executor.
- Decision: the question or condition that the Executor evaluates, and an optional loop limit.

The diagram and the Mermaid export show only the labels. The details are in the editor and in the Markdown export.

## Rules

1. A Flow has exactly one Start. The user cannot delete the Start. The user can only rename it.
2. A Flow has one or more Ends.
3. Each Element is reachable from the Start.
4. Each Element has a path to an End.
5. Each Decision outcome has a label. The label is not empty and is unique in its Decision.
6. A Loop goes back to an Action or a Decision. A Loop cannot go back to the Start.
7. Each Loop contains a Decision with an outcome that exits the Loop.
8. A Decision loop limit is a positive whole number. When the Executor exceeds the limit, it stops and asks a human.
9. The diagram is always top-down. The layout is automatic.
10. An Action has exactly one outgoing path. Parallel paths are not supported.
11. A Flow can be incomplete while the user builds it. The editor shows each broken rule as a hint, not as an error, and does not block the user. The Markdown export accepts only a Flow that obeys all rules.

## Execution

1. The Executor begins at the Start.
2. At an Action, the Executor does the instructions. Then it follows the single outgoing path.
3. At a Decision, the Executor evaluates the question. Then it follows exactly one Decision outcome.
4. If the Executor cannot select an outcome with confidence, it stops and asks a human.
5. At an End, the Flow is complete.

## Authoring

1. A new Skill starts with one Start.
2. The user adds an Action or a Decision after the selected Element. The editor connects the new Element automatically.
3. After a Decision, the user can add one Element for each Decision outcome.
4. From an Action or a Decision, the user can draw a Loop back to an Action or a Decision.

## Patterns

### Sequence

```mermaid
flowchart TD
  start(["Start"]) --> read["Read the issue"]
  read --> write["Write the fix"]
  write --> done(["Done"])
  classDef startEl fill:#d1fadf,stroke:#039855
  classDef endEl fill:#e4e7ec,stroke:#475467
  class start startEl
  class done endEl
```

### Decision with two outcomes

```mermaid
flowchart TD
  start(["Start"]) --> check{"Is the issue clear?"}
  check -->|yes| fix["Write the fix"]
  check -->|no| ask["Ask the reporter"]
  fix --> done(["Fixed"])
  ask --> stop(["Waiting for input"])
```

### Decision with three outcomes

```mermaid
flowchart TD
  start(["Start"]) --> kind{"What is the change?"}
  kind -->|bug| bug["Write a failing test"]
  kind -->|feature| spec["Write a spec"]
  kind -->|docs| docs["Edit the docs"]
  bug --> done(["Done"])
  spec --> done
  docs --> done
```

### Merge after a Decision

```mermaid
flowchart TD
  start(["Start"]) --> tests{"Do tests exist?"}
  tests -->|yes| run["Run the tests"]
  tests -->|no| add["Add tests"]
  add --> run
  run --> done(["Done"])
```

### Loop with exit

```mermaid
flowchart TD
  start(["Start"]) --> write["Write the code"]
  write --> test["Run the tests"]
  test --> pass{"Do the tests pass?"}
  pass -->|no| write
  pass -->|yes| done(["Done"])
```

### Nested Loops

```mermaid
flowchart TD
  start(["Start"]) --> plan["Make a plan"]
  plan --> step["Do the next step"]
  step --> ok{"Is the step correct?"}
  ok -->|no| step
  ok -->|yes| more{"Are steps left?"}
  more -->|yes| step
  more -->|no| review{"Is the result good?"}
  review -->|no| plan
  review -->|yes| done(["Done"])
```

## Not in scope

- Parallel paths. See rule 10.
- Sub-flows. A Skill cannot call another Skill as a sub-flow. To use another Skill, name it in the instructions of an Action.
