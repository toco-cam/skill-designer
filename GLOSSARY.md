# Skill Designer

This context defines the concepts used to model reusable skills and workflows as visual processes.

## Language

**Skill**:
A reusable description of a process, written to guide an AI agent through actions and decisions.

**Executor**:
The AI agent that follows a skill's actions and decisions.

**Flow**:
The path through a skill's actions and decisions, including branches and repetitions.

**Action**:
A step that directs the executor to perform work using its instructions.

**Decision**:
A step that poses a question or condition and selects a next path based on an outcome.

**Decision outcome**:
A labeled possible result of a decision that identifies the next path.

**Connection**:
A directed link from one step in a flow to another.
_Avoid_: Edge

**Loop**:
Repeated execution of part of a flow, with a decision outcome that exits the repetition.
