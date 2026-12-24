---
description: How pages with the App Router of Next.js are written
applyTo: "**/app/**/*.tsx,**/app/**/*.ts,**/proxy.ts,**/next.config.*"
---

# Next.js

- A component runs on the server, unless it needs state, an event or the browser. Put `"use client"` on the smallest part that needs it.
- Anybody can call a Server Action with a request of their own. Each one checks who asks, what they may do and what they sent, also when its page did that already.
- Check access where the data is read. A layout or `proxy.ts` can send people to the login, but does not protect the data.
- What a client component gets as a prop goes to the browser. Give it only the fields that it shows, and never a whole row.
- Only modules of the server read a secret or the data. `import "server-only"` makes the build check that, but it also throws in a test runner that does not know it, so look at how the tests run first.
- A variable with `NEXT_PUBLIC_` is public.
- Say for each request for data if it may come from a cache and for how long. What belongs to one person is never in a shared cache. After a change, refresh what shows it.
- Start requests that do not need each other together. Slow parts get their own `Suspense`, so that the rest shows at once.
- Show what happens while it loads, when there is nothing, and when it fails.
- Use the right element, such as `button`, `label` and `a`. Everything works with the keyboard and has a name that a screen reader can say.
- Read the documentation of the version in `package.json`. Caching and the names of files change between versions.
