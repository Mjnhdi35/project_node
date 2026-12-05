# Technical plan — {{TASK_ID}}: {{TITLE}}

## Approach

<!-- The chosen approach in a few sentences. -->
_TBD_

## Options considered

<!-- Options with trade-offs and why the chosen one wins. For an S task one line is enough. -->
_TBD_

## Scope

<!-- The approved contract of this plan. Changing any value here is a MATERIAL change and needs the user's re-approval.
write_set: globs of every file that may change (tests included). acceptance_criteria: same ids as the brief. -->

```json scope
{
  "type": "{{TYPE}}",
  "size": "M",
  "acceptance_criteria": { "AC-1": "_TBD_" },
  "write_set": [],
  "dependencies": [],
  "contracts": [],
  "data_changes": [],
  "env_changes": [],
  "approach": "_TBD_",
  "risk_level": "low",
  "security_review": false,
  "rollback": "_TBD_"
}
```

## File plan

<!-- Ordered list: path, change, owner (implementer or test-engineer). -->
_TBD_

## Test plan

<!-- Every AC id → test file and level (unit, e2e, manual with steps). -->
_TBD_
