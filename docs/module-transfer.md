# Moving the publisher's modules into a Sprinter RPG world

For a GM who owns the publisher's Foundry modules for this game and wants their maps, art, journals and text in a `sprinter-rpg` world. You need to be able to install a Foundry module from a manifest URL; nothing else technical.

This is optional. The system works without it.

## 1. What this is, and what it is not

- Two small helper modules, published with each release of this system: **Sprinter Module Transfer: Exporter** (`sprinter-official-exporter`) and **Sprinter Module Transfer: Importer** (`sprinter-official-import`).
- **Nothing of the publisher's is included or distributed.** No text, picture, map or journal is in this system, in the helper modules or in their release files. The helpers only move what is already in modules you own.
- **You need the publisher's modules for this game, bought and installed through Foundry, on the same server** that runs your Sprinter world. Find them in Foundry's own package list under the game's name (the top-level `README.md` of this repository names the game and its publisher).
- Not affiliated with or endorsed by the publisher.
- Why two modules: the publisher's modules only run in a world on the publisher's own system, and Foundry never opens their packs in a Sprinter world. So the exporter runs in a world on the publisher's system and writes one file; the importer runs in your Sprinter world and reads it.

## 2. Install

Both modules are release assets of this system's public repository (the address in `system.json`'s `url`). In Foundry's setup screen, Add-on Modules, Install Module, paste a manifest URL in the field at the bottom:

| Module | Manifest URL |
|---|---|
| Exporter | `https://github.com/shinierball/sprinter-rpg/releases/latest/download/sprinter-official-exporter.json` |
| Importer | `https://github.com/shinierball/sprinter-rpg/releases/latest/download/sprinter-official-import.json` |

Then:

1. In a world on the publisher's system (make one if you have none), enable the publisher's modules and the exporter.
2. In your `sprinter-rpg` world, enable the importer.

**The importer must be from the same release as the system.** If it is not, the GM gets one warning and the importer registers nothing (no button, no text source) until both are updated:

> This importer was built for Sprinter RPG 8.14.1; this world runs 8.15.0. Update both to the same release.

(The two version numbers are examples.) After updating the system, update the importer as well. The exporter does not depend on the system's version.

Only the GM can use either module.

## 3. Export, then import

**Use one browser for both halves**, on `localhost` or an `https` address. The exporter leaves a ticket (the file's path and its key) in that browser's `localStorage`, and the importer finds it there by itself. On a plain `http` address, see section 4.

### Export, in the world on the publisher's system

1. Log in as the GM. Enable the publisher's modules and the exporter.
2. Open the Compendium sidebar and press **Export for Sprinter** in its header. (If no enabled module has packs to export you get "No active module of this system has packs to export.")
3. A window shows the ticket string (`<path>#<key>`). Press **Copy and close**. You need the string only if the import runs in another browser.

The file goes to `worlds/<world>/sprinter-export/<random>.json` on the server, compressed and encrypted. The key never goes to the server. The file is a copy of the publisher's content, made for your own use on your own server. Do not share it.

### Import, in the Sprinter world

There are two places.

**The text, through the Sourcery Importer.** Do this first: it reads the file without using it up.

1. Open the Sourcery Importer. The line "Text sources:" lists the publisher's modules when the importer is enabled.
2. Either choose your PDFs as usual (the modules' text is laid over the PDF's, field by field) or press **Read without PDFs** to import from the modules alone.
3. Review and commit as for a PDF import.

**The importer window.** In the Compendium sidebar press **Scenes and art from the modules** (window title "Scenes, art and journals from the modules"). It has two sections.

*From the installed modules* needs no exported file and can be used at any time: **Preview the art** counts, by kind, what would change (portraits and token pictures on our canon mobs and characters, the world actors made from them and their placed tokens); **Apply the art** writes it. Every picture is by reference to the publisher's installed module. A picture you set yourself is never replaced.

*From the bundle* (the exported file):

1. Press **Read the bundle**. From another browser, paste the ticket string into the field first.
2. Tick what to import: **Scenes** and **Journals** (both ticked at the start) and, when you want more than one run, **Keep the bundle for another run (do not spend it)**. Press **Import**. It writes the scenes, then the journals (into the world compendium Sourcery Rulebook; an entry you edited is kept). The scene rows and journal counts are shown under the button; **Preview the journals (optional)** is a look before the press.
3. Optional, after the import: **Place the publisher's tokens**, one scene at a time. Each token is pointed at our mob of the same name; a token with no mob of ours is skipped.
4. **Discard the bundle** when you are finished, if you kept it.

### The order of a full run

1. Export, in the world on the publisher's system.
2. The text, through the Sourcery Importer.
3. "From the bundle": read, Import, place tokens if you want them.
4. Apply the art, and again whenever you import a book for the first time (a later Sourcery re-import keeps the art by itself).

### Kept and spent

The bundle is **spent** once, by Import: the file on the server becomes an empty marker and this browser forgets its ticket, so a later run needs a new export. It is spent only when the ticked parts left nothing to run again. A scene or journal that failed, or a scene refused for a missing picture or map, keeps it, and the window says which; so does the keep box. A failed or refused import never spends it, so you can try again. The window that ran the import still holds the bundle in memory, so tokens can follow in that same window. Importing only the journals also spends it, so tick the keep box when the scenes are still to come. The text through the Sourcery Importer reads the file without spending it, but it cannot read a file that has been spent.

## 4. On a plain `http` address

A browser only encrypts on `localhost` or `https`. On any other address (a LAN address, or a remote server without `https`) the exporter cannot seal the file and **does not upload it**: it downloads the bundle to your computer and says so ("This address is not a secure context, so the bundle was not uploaded."). This is deliberate: an unencrypted file on the server would be readable by anyone who can guess its address. The downloaded file is a copy of the publisher's content, for your own use: do not share it.

1. Export as above. The file arrives in your browser's downloads folder (`sprinter-export-<date>.json`). No ticket is stored.
2. In the importer window, choose that file with the file button, then press **Read the bundle**. The importer then works as in section 3, except that Import does not spend anything (there is nothing on the server to spend).
3. Once you have read the file the window says: "The Sourcery Importer can now use this bundle for the text until you reload this page." Open the Sourcery Importer **without reloading the page** and import the text as in section 3. After a reload, read the file again.
4. **Delete the downloaded file when you are done.** **Discard the bundle** in the window makes the page forget it.

A sealed file read from the file button needs its key in the ticket field above it.

## 5. The same server, the exact version, and refusals

The importer reads a bundle only when it was exported on this server (or is a file you choose yourself), **and** only when every one of the publisher's modules the bundle names is installed on this server at exactly the version the bundle names. Otherwise it reads nothing and says why. This check shows that the modules are installed on this server. It is not a licence check.

The lines you may see:

- A module is missing or at another version:
  > not-owned: nothing was read, because this server does not have the publisher's modules the bundle was made from (…). Install them at those versions on this server, then read again.
  The brackets list each module as "is not installed" or "is X here, the bundle names Y". A bundle exported on another server is refused for this reason; install the same modules at the same versions here.
- A pasted ticket that does not point at this server's export folder:
  > bad-ticket-path: this ticket does not point at a file in this server's export folder (worlds/<world>/sprinter-export/); a bundle exported on another server is not read
- An unencrypted file found on the server (a file an older exporter uploaded, or one put there by hand):
  > unsealed-refused: the file on the server is not sealed, so it could be read at an open address. It is not read. On a plain-http server, download the bundle and read it from the file button

**After the publisher updates a module, export again.** The bundle is a copy made at export time, and the version check above compares it with what is installed now.

**Recipes made for another module version.** The importer finds each of the publisher's documents by its id first and, when that fails, by name. The matching tables shipped with the importer were made against particular module versions. When yours differs, the window shows one line per module, for example:

> <module id>: Recipes made for 1.0.2, your module is 1.0.3: 750 of 750 documents found by id, 0 by name.

or, for a module you have not installed, "<module id>: Recipes made for 1.0.2, this module is not installed." Each line starts with the id of the module it is about. The counts appear once a bundle is read. The version numbers are examples. This is a report, not a refusal: nothing is switched off and you may go on. A document whose id survived pairs as before; one the publisher removed shows as missing; a new one is ignored; changed text comes in marked unverified. If many documents are missing, update the importer to the latest release.

## 6. Things to know

- **The pictures are by reference.** Nothing of the publisher's is copied into your world. Every picture points at the publisher's installed module, so **the publisher's modules must stay installed on every server that runs an imported world** (a picture on a server without them does not load).
- **The publisher's generic placeholder token is skipped.** A document whose only picture in the modules is that placeholder keeps our icon.
- **A picture you set yourself is never replaced.**
- **Only the GM** can open the importer window, use the text source, or run the exporter. A player gets no button.
- **The key is kept in this browser.** The ticket's key sits in this browser's `localStorage`, which any script on the same page (any module active on your server) can read. The key protects the file on the server, not the bundle from your own modules. Enable only modules you trust while a ticket is stored.
- **Exports leave markers behind.** Foundry's file API cannot delete files, so each export leaves an empty marker file under `worlds/<world>/sprinter-export/`. Delete that folder by hand when the import is finished.
- **The importer's own marks** on the documents it touches are flags under its own scope, `sprinter-official-import`.
- **Hosted services (The Forge and similar).** The hosted path has not been tried yet. The pictures' by-reference rule and the same-server rule mean the publisher's modules would have to be installed on the hosted server too. See `docs/hosting-on-the-forge.md` for what has been tried there.

## 7. Removing it

Disable the exporter and the importer (and delete them from Foundry's Install screens if you like). What stays in the world:

- The imported scenes, journals, and text-filled compendiums are ordinary documents of your world. Pictures keep pointing at the publisher's modules (keep those installed, or they do not load).
- The importer's marks, flags under the `sprinter-official-import` scope, stay on the documents it wrote. Nothing reads them once the importer is off.
- Delete the `worlds/<world>/sprinter-export/` folder if it is still there.
