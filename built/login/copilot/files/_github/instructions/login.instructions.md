---
description: How routes and the data of a person are protected, with better-auth
applyTo: "**/login/**,**/auth/**,**/auth.ts,**/session.ts,**/*.guard.ts,**/*.controller.ts,**/*.service.ts"
---

# Login and data of a person

- A new route is closed with the guard of the session, unless the story says that it is public. A comment on a public one says why.
- Who asks comes from the session, and never from an id in the address, the body or a header.
- Each query for data of a person has that person in it, also one that changes or deletes. Do not read the row first and compare its owner after that.
- An id in a request can also point to something else, such as the folder for a note. Check in the same way that it belongs to the person.
- What belongs to somebody else gets the same answer as what is not there, which is 404.
- A test tries each closed route without a session, and with a second person who wants to read and to change what the first one has.
- The secret of better-auth is random, has at least 32 characters, and is another one on each server. The app does not start without it. To change it, put the new one first in `secrets` and keep the old one behind it.
- `baseURL` and `trustedOrigins` name the exact addresses of the product, and in production never localhost. `disableCSRFCheck` and `disableOriginCheck` stay off.
- A session lives 7 days and gets longer while it is used. Write `expiresIn` when the product needs something else. With `cookieCache`, a session that was ended still works until the cache is old.
- A new password ends the other sessions. Set `revokeSessionsOnPasswordReset`, and send `revokeOtherSessions` when a person changes it.
- A field of a user that the server decides, such as a role, has `input: false`. Without it, a person can choose the value when they register.
- A plugin or a new way to log in can need new tables or fields. `auth generate` writes them in the schema of Prisma, and Prisma makes the migration. `auth migrate` does not work with Prisma.
- The limit of tries counts in the memory of one process. With several of them, set `rateLimit.storage`. It reads the address of a person from a header, so `ipAddressHeaders` names only one that your proxy always replaces.
- A provider in `trustedProviders` can open an account that has the same email, also when it never checked that email. Leave the list empty, unless you know that it checks.
