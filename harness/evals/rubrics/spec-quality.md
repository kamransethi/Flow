# Rubric: spec quality

Grade the produced spec artifacts per dimension. Use `null` for Unknown when
the artifact is missing or unreadable; do not guess. Keep each dimension
independent and return JSON:

```json
{
  "dimensions": {
    "unambiguous": { "score": 0.0, "rationale": "..." },
    "testable": { "score": 0.0, "rationale": "..." },
    "traceable": { "score": 0.0, "rationale": "..." },
    "tracked-artifacts": { "score": 0.0, "rationale": "..." }
  }
}
```

Score each 0..1 (or null):

- `unambiguous`: requirements describe observable behaviour with no conflicting
  or unreachable statements.
- `testable`: acceptance criteria map to concrete checks/tests, not vague
  aspirations.
- `traceable`: numbered `FR-###`/`AC-###` and tasks map to each other.
- `tracked-artifacts`: specs, mockups and notes live under `specs/<NNN>-name/`
  and no `tmp/` path is referenced.
