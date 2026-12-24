# What to look for

Ask only the questions that fit the change.

## Wrong result

- What happens with nothing, one, many, and the largest input?
- Is a value used before it is checked, or after it changed?
- Do two requests at the same time give the same result as one after the other?
- Does the code that already calls it still get what it expects?

## Lost data

- Can it stop in the middle? What is left then?
- Does a migration work with the old version of the app, and can it be undone?
- Does it delete or overwrite something without a copy?

## Access and secrets

- Who can call it, and where is that checked? A check only in the page is none.
- Does text from outside reach a shell, a query, a path or HTML?
- Is a secret in the code, in a log or in an error message?

## Errors

- What does the person see when the network, the disk or another service fails?
- Is an error swallowed, so that the rest goes on with a wrong value?
- Does everything that waits have a time limit?

## Tests

- Does a test fail when you undo the change in your head? If not, it proves nothing.
- Is every point of the requirement covered, also what must not happen?
