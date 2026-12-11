---
title: Export
nav: Export
order: 4.5
description: Export a markdown document from Markydowny as a web page (HTML), a searchable PDF, or a Word document (.docx), in the app or in your browser.
---

# Export

Click **Export** in the header and pick a format. In the app, the same three are under **File > Export**. An export is of the document as it is on screen, with edits you haven't saved yet. The markdown file itself isn't changed.

| Format | What you get |
| --- | --- |
| **Web page** (`.html`) | One HTML file styled like Markydowny's rendered view, light or dark to match the reader's system. Images Markydowny can reach are saved inside the file, so it works offline and anywhere you move it. |
| **PDF** | The print dialog, with only the document on the page, on white. Choose **Save as PDF** (on Linux, **Print to File**; on Windows, **Microsoft Print to PDF**). The text stays text, so you can search the PDF and copy from it. |
| **Word document** (`.docx`) | A document for Word and other word processors. Headings use Word's heading styles, so they show up in the navigation pane. Bold, italic, strikethrough, code, links, lists, task lists, quotes, code blocks, tables, rules and images all come across. |

## Where it's saved

| Where | Web page and Word document |
| --- | --- |
| The app | The Save panel, named after the document (`README.md` becomes `README.html` or `README.docx`), in the document's folder |
| Chrome, Edge and other Chromium browsers | The browser's Save dialog, named the same way |
| Safari and Firefox | A download, usually to your Downloads folder |

In the app, a name typed without the extension gets it added, so an export never replaces the markdown file it came from.

PDFs are named in the print dialog. Browsers suggest the document's name (`README`).

## Images

Images in the document go into the web page and the Word document when Markydowny can read them:

- In the app, images stored next to the document (any path relative to it).
- On the web, images from a folder you dropped, and images written into the markdown as `data:` URLs.
- Images on the web (`https://…`) stay links in a web page. In a Word document they show their alt text, linked to the image.

A picture Word can't hold, such as SVG or WebP, is converted to PNG first. An image Markydowny can't reach shows its alt text in a Word document. In a web page it keeps its path, so it still shows if you save the page next to the image.

## Good to know

- Scripts in the markdown's HTML are left out of an exported web page.
- Word has no in-document anchors like a web page's, so `#section` links go to a bookmark on the heading instead. Links to other markdown files keep their text but don't link anywhere.
- On the web, printing the page any other way (<kbd>⌘P</kbd>, or the browser's menu) also prints only the document.
