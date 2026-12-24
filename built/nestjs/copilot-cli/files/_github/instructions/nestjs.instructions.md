---
description: How an API with NestJS is written
applyTo: "**/*.controller.ts,**/*.service.ts,**/*.module.ts,**/*.guard.ts,**/*.pipe.ts,**/*.interceptor.ts,**/main.ts"
---

# NestJS

- A controller takes the request, checks it and calls a service. The rules of the product are in the service, which knows nothing of HTTP requests.
- Check each body, parameter and query with a schema or a pipe before a service gets it. Refuse fields that nobody knows.
- A route is closed unless it says that it is public. A guard says who asks, and the query says what is theirs.
- Return only the fields that the contract names, and never a whole row.
- Give each list a limit, and a way to get the next part.
- Answer with the right status: 400 for wrong input, 401 without a login, 403 without the right, 404 when it is not there, 409 for a conflict. An error says nothing about the inside of the server.
- One module for each feature. Another module uses what it exports, and not its files. Solve a circle by moving what both need, and not with `forwardRef`.
- Call `enableShutdownHooks()`, and close connections and finish requests when the server stops, because each deployment stops it.
- What is slow or can fail outside, such as an email, happens after the answer in a job that can run twice.
