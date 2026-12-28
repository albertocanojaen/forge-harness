---
description: How to change what an API takes and gives, without breaking an app that is installed
applyTo: "**/contracts/**"
---

# Contracts between the apps

- One schema says what the API takes and gives. Both sides use it, and the type comes from it.
- A request with a field that nobody knows is refused. An app does not refuse such a field in an answer, so that the API can add one.
- An app on a phone is old for months, and nobody can update it from here. So when a field, a value or a route goes away or gets another name, type or meaning, the new one first comes next to the old one. The API takes both and gives both, also when the story says "in the place of". Tell the person that the old one is still there and why.
- When a request has the old and the new one and they do not agree, refuse it.
- A new field in a request is optional, or has a default, as long as an old app does not send it.
- A new value in a list of known ones, such as a state, breaks an old app that checks the list. Look at what the old app does with it.
- A test sends what the old app sends, and reads from the answer what the old app reads.
- The old one goes away in a change of its own, when the numbers say that nobody uses it.
