---
name: code-review
description: Review code changes for correctness, regressions, security issues, and missing coverage. Use when asked to review a diff or pull request.
---

# Code review

Review the requested changes before suggesting edits.

1. Read the full diff and inspect the surrounding implementation.
2. Report actionable findings first, ordered by severity. Include file paths and line numbers.
3. Focus on bugs, security boundaries, data loss, and missing behavior. Avoid style-only feedback.
4. If you find no issues, say so and mention which areas you inspected and any remaining test gaps.
5. Do not change files unless the user asks you to implement the findings.
