---
description: How to take, keep, show and delete the files of people
applyTo: "**/files/**,**/storage/**,**/uploads/**,**/files.ts,**/*upload*"
---

# Uploads and files

- An upload has a limit of its size, and it is counted while the file comes in. The header with the length can lie or not be there. Over the limit, answer 413 at once, close the connection, and do not read the rest.
- A list names the types that are allowed. HTML and SVG are not in it, because they can run code in the browser. The type that a person sends is only what they say, so look at the first bytes when something else opens the file.
- The app makes the key of a file, such as a random id. The name from the person is only text to show, and is never a part of a path or a key.
- Each route for a file checks whose it is, also the ones that list, add and delete. The answer for somebody else is 404.
- A file goes out with its saved type, `x-content-type-options` set to `nosniff`, and its name encoded in `content-disposition`. A type that a browser should not show goes out as `attachment`.
- A file and its row are saved in two places, and each one can fail alone. To add, save the content first and then the row. To delete, delete the row first and then the content. So at worst there is content without a row, which harms nobody, and never a row without its content.
- When the content cannot be deleted after its row is gone, the file is gone for the person. Write it to the log or try again in a job, and do not bring the row back.
- Tests send a file that is too large, a name with `../` and a second person, and let the storage fail when it saves and when it deletes.
