# Skill Designer

This context defines the concepts used to model reusable skills and workflows as visual processes.

## Language

**Skill**:
A reusable description of a process, written to guide an AI agent through actions and decisions.

**Executor**:
The AI agent that follows a skill's actions and decisions.

**Flow**:
The path through a skill's elements, including branches and repetitions.

**Element**:
A building block in a flow. An element is a Start, Action, Decision, or End.

**Start**:
The single entry point where the executor begins a flow. It leads to an Action or Decision.

**Action**:
An element that directs the executor to perform work using its instructions.

**Decision**:
An element that poses a question or condition and offers at least two outcomes, each selecting a next path.

**Decision outcome**:
A possible result of a Decision, identified by a non-empty label unique to that Decision, that selects the next path.

**End**:
A terminal element where a flow path finishes.

**Loop**:
Repeated execution of one or more elements, initiated by an Action or Decision and returning to an Action or Decision. A loop includes a Decision outcome that exits the repetition.
