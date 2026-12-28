---
description: How to write jobs that lose nothing and do no harm when they run twice
applyTo: "**/jobs/**,**/worker/**,**/handlers.ts,**/*.service.ts"
---

# Work in the background

- Save a job in the same transaction as the change that it belongs to. Then both are there, or none of them.
- A handler can run twice, and it can stop after each line. Give a payment, an email and each other call to outside a key that is the same in every run, such as `refund-ORDER_ID`. When the other side takes no key, save what is done, and say which harm is left.
- A call that failed can still have worked, because only its answer got lost. So "not marked as paid" does not mean that nobody paid. Before you undo a step or give it up, find out what happened. Ask the other side, or do the step again with its key until the answer is there. Undo it only then. Else a refund is lost, or gives back money that nobody took.
- Jobs do not always run in the order in which they were added, because one that failed waits. A handler looks at the state now, and is right when the other job was first.
- The data of a job has ids and small values, and never a whole record, a secret or data of a person. The handler reads the rest, and ends well when it is gone.
- Jobs of the old version still wait when the new one starts. A new field in the data of a job is optional or has a default, and a kind of job keeps its name and its handler until none is left. A test runs a job with the old data.
- A job ends well before the time after which the queue starts it again. Give each call to outside a limit of time, and split long work into several jobs.
- A test stops the handler after each step to outside, runs it again, and finds each effect once.
