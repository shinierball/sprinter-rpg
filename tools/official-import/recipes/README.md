# Match recipes

Match recipes for the module transfer: our ids, the publisher's document `_id`s, `BOOKS` ids, module and pack ids, hashes and
numbers only. No name, slug, file name or text from a module or a book.

- `scenes.match.json`, `documents.match.json`, `journals.match.json`: our id (or book) to the publisher's document `_id`.
- `unmatched.json`: every document of the publisher's modules that no entry pairs, with its kind and why: `official-only` (it has
  no counterpart of ours), `variant` (a level or per-floor variant) or `copy` (another copy of it is matched).
- A hand match carries no marker: it is an entry whose `nameHash` is not the hash of our document's name.
- `art.match.json`: our id to the pictures of a module that it takes: a folder (`tokens`, `portraits`, `images`) and the SHA-256
  of the decoded file name, never a path or a name; `none: true` is a deliberate "no art" (the generic placeholder, or a hand
  decision).
