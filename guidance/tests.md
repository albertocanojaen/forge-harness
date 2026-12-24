---
description: How tests are written
applies_to: ["**/*.test.*", "**/*.spec.*", "**/test_*.py", "**/*_test.py", "**/*_test.go"]
---

# Tests

- A test proves one thing that somebody asked for, and its name says which.
- It fails when the behavior is wrong. See it fail once before you trust it.
- It checks what goes out, such as a result, a message or a saved row, and not which function was called.
- Cover what goes wrong too: wrong input, no access, nothing there, a service that does not answer.
- It needs no network, no real clock and no other test. Pass those in.
- Never make a test weaker so that it passes. When it is wrong, say why in the change.
