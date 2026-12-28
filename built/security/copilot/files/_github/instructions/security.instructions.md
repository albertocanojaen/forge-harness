---
description: What always holds for secrets, access and text from outside
applyTo: "**"
---

# Security

- A secret is never in the code, in a log, in a message or in a test. Name its variable.
- Check on the server who may do something, in each place where it can be done.
- Text from outside never becomes a part of a shell command, a query or HTML. Pass it as a value.
- A path from outside stays in its folder, also through a link.
- Ask for the smallest access that does the work, and for the shortest time.
- Before you add a package, look at who maintains it and if a few lines would do.
