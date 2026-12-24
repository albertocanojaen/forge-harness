---
description: How a change gets to staging and production
applyTo: .github/workflows/**,deploy/**,**/*Dockerfile*,**/compose*.yaml,**/compose*.yml,**/docker-compose*.yml
---

# Delivery

- Build once. What runs in production is the same image or package that ran on staging, named by its commit or digest and never by `latest`.
- A person approves production. A workflow never goes around that approval.
- The old and the new version run at the same time during a deployment, so each change of the database, the API or a job works with both.
- A deployment waits until the new version is healthy. If it is not, the old one runs again and the workflow fails.
- Two deployments to the same environment never run at the same time, and a new one does not stop one that is halfway.
- A workflow starts with `permissions: {}` or read access, and each job adds only what it needs. Prefer a short-lived login with OpenID Connect to a key that is kept.
- Pin an action from outside to the full SHA of a commit, with its version in a comment.
- Text from outside, such as the title of a pull request, gets into a script as a variable of `env`, and never as an expression inside the script.
- A secret belongs to one environment. It is not in an image, in an argument of a build or in a log.
- An image has a pinned base, runs without root, and has only what the app needs to run.
