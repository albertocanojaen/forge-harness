---
description: How components with React are written
applyTo: "**/*.tsx,**/*.jsx"
---

# React

- What can be worked out from props or state is worked out while it renders, and is not a second state.
- An effect connects to something outside React, such as a timer or a subscription, and cleans up after itself. What follows from a click goes in the handler of the click.
- A component changes nothing outside itself while it renders, and never changes a prop or a state in place.
- An item of a list has a key from its data. The position is a key only when the list never changes.
- A request that is not needed any more does not change the page. Stop it, or ignore its answer.
- Show what happens while it loads, when there is nothing, and when it fails.
- An action, a link and a field each use the element or the component that is made for it, and not a plain box with a handler. All of it works without a mouse or a finger.
- Each control has a name that says what it does and to what, also when a list has the same button in every row.
- What changes without a new page is said to a screen reader.
- Text from outside is shown as text, and never as HTML.
- A test finds things as a person does, by role, name or text, and not by a class or an id for tests.
