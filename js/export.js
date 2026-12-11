/**
 * Markydowny export: a document as a web page (.html) or a Word document (.docx). PDF is the
 * browser's (or the app's) print, which app.js sets up; nothing here.
 *
 * Pure functions, written as a classic script like core.js: app.js loads it the first time a
 * document is exported, and Node's tests require it. Nothing is fetched here: app.js hands in
 * the rendered HTML and the images' bytes.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.MarkyExport = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ------------------------------------------------------------------
    // HTML
    // ------------------------------------------------------------------

    // The rendered view's look, standing on its own: light or dark with the reader's system, and
    // plain on paper.
    const HTML_STYLE = `
:root {
    color-scheme: light dark;
    --bg: #f5f4f0;
    --surface: #ffffff;
    --surface-2: #f4f5f7;
    --text: #1d2635;
    --text-muted: #5d6879;
    --border: #e2e4e9;
    --accent: #2f5aa8;
    --coral: #ef7f63;
    --code-bg: #f4f5f7;
}
@media (prefers-color-scheme: dark) {
    :root {
        --bg: #12151a;
        --surface: #191d24;
        --surface-2: #20252e;
        --text: #e5e9f0;
        --text-muted: #9aa4b4;
        --border: #2b313b;
        --accent: #7ea3f7;
        --coral: #f2957d;
        --code-bg: #20252e;
    }
}
* { box-sizing: border-box; }
body {
    margin: 0;
    padding: 32px 16px;
    background: var(--bg);
    color: var(--text);
    font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
}
main {
    max-width: 880px;
    margin: 0 auto;
    padding: 56px 64px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    font-size: 1.0625rem;
    line-height: 1.7;
    overflow-wrap: break-word;
}
main > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; letter-spacing: -0.02em; margin: 1.8em 0 0.6em; }
h1 { font-size: 2.25rem; letter-spacing: -0.03em; margin-top: 0; }
h2 { font-size: 1.5rem; padding-bottom: 0.35em; border-bottom: 1px solid var(--border); }
h3 { font-size: 1.2rem; }
h4 { font-size: 1.05rem; }
h5, h6 { font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
p, ul, ol, blockquote, pre, table { margin: 0 0 1.1em; }
ul, ol { padding-left: 1.5em; }
li + li { margin-top: 0.3em; }
li > ul, li > ol { margin: 0.3em 0 0; }
li::marker { color: var(--text-muted); }
li:has(> input[type="checkbox"]) { list-style: none; margin-left: -1.5em; }
input[type="checkbox"] { margin: 0 0.55em 0 0; vertical-align: -0.1em; accent-color: var(--accent); }
a { color: var(--accent); text-underline-offset: 3px; }
strong { font-weight: 650; }
code {
    font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
    font-size: 0.875em;
    background: var(--code-bg);
    border: 1px solid var(--border);
    padding: 0.1em 0.4em;
    border-radius: 6px;
}
pre {
    background: var(--code-bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px 20px;
    overflow-x: auto;
    line-height: 1.55;
}
pre code { background: none; border: 0; padding: 0; font-size: 0.85em; }
blockquote {
    border-left: 3px solid var(--coral);
    background: color-mix(in srgb, var(--coral) 7%, transparent);
    border-radius: 0 10px 10px 0;
    padding: 12px 18px;
    margin-left: 0;
    margin-right: 0;
    color: var(--text-muted);
}
blockquote > :last-child { margin-bottom: 0; }
table { border-collapse: collapse; display: block; width: max-content; max-width: 100%; overflow-x: auto; font-size: 0.95em; }
th, td { padding: 8px 14px; border: 1px solid var(--border); }
th { background: var(--surface-2); font-weight: 650; text-align: left; }
hr { border: 0; height: 1px; background: var(--border); margin: 2.2em 0; }
img { display: block; max-width: 100%; height: auto; margin: 1.5em auto; border-radius: 12px; }
@media (max-width: 700px) {
    body { padding: 0; }
    main { padding: 28px 20px; border: 0; border-radius: 0; }
}
@media print {
    body { background: none; padding: 0; }
    main { max-width: none; padding: 0; border: 0; }
    pre { white-space: pre-wrap; }
    pre, blockquote, table, img { break-inside: avoid; }
    h1, h2, h3, h4, h5, h6 { break-after: avoid; }
}
`.trim();

    /**
     * A web page of its own holding `body` (the rendered document's HTML), titled `title` (see
     * MarkyCore.exportTitle), with
     * the rendered view's styling inside it, so it reads the same opened anywhere, offline.
     */
    function htmlDocument({ title, body }) {
        return [
            '<!DOCTYPE html>',
            '<html lang="en">',
            '<head>',
            '<meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width, initial-scale=1">',
            '<meta name="generator" content="Markydowny">',
            // Nothing in the page runs, whatever raw HTML the markdown carried.
            '<meta http-equiv="Content-Security-Policy" content="script-src \'none\'">',
            `<title>${escapeHtml(title || 'Untitled')}</title>`,
            `<style>\n${HTML_STYLE}\n</style>`,
            '</head>',
            '<body>',
            '<main>',
            String(body || '').trim(),
            '</main>',
            '</body>',
            '</html>',
            '',
        ].join('\n');
    }

    // ------------------------------------------------------------------
    // Zip (the container a .docx is)
    // ------------------------------------------------------------------

    let crcTable = null;

    function crc32(bytes) {
        if (!crcTable) {
            crcTable = new Uint32Array(256);
            for (let n = 0; n < 256; n++) {
                let c = n;
                for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
                crcTable[n] = c >>> 0;
            }
        }
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
    }

    function toBytes(data) {
        return typeof data === 'string' ? new TextEncoder().encode(data) : data;
    }

    /**
     * A zip archive of `entries` ([{ name, data }], data a string or a Uint8Array), stored
     * without compression: every zip reader opens it, Word included, and nothing more is needed
     * to write it. Returns a Uint8Array.
     */
    function zip(entries) {
        const files = entries.map(entry => {
            const name = new TextEncoder().encode(entry.name);
            const data = toBytes(entry.data);
            return { name, data, crc: crc32(data) };
        });
        // 1980-01-01 00:00, zip's earliest date: the same document always zips to the same bytes.
        const DOS_TIME = 0;
        const DOS_DATE = (0 << 9) | (1 << 5) | 1;
        let size = 22;
        for (const f of files) size += 30 + f.name.length + f.data.length + 46 + f.name.length;
        const out = new Uint8Array(size);
        const view = new DataView(out.buffer);
        let pos = 0;
        const u16 = (v) => { view.setUint16(pos, v, true); pos += 2; };
        const u32 = (v) => { view.setUint32(pos, v >>> 0, true); pos += 4; };
        const bytes = (b) => { out.set(b, pos); pos += b.length; };

        for (const f of files) {
            f.offset = pos;
            u32(0x04034b50);
            u16(20); // version needed
            u16(0x0800); // names are UTF-8
            u16(0); // stored
            u16(DOS_TIME);
            u16(DOS_DATE);
            u32(f.crc);
            u32(f.data.length);
            u32(f.data.length);
            u16(f.name.length);
            u16(0);
            bytes(f.name);
            bytes(f.data);
        }
        const directory = pos;
        for (const f of files) {
            u32(0x02014b50);
            u16(20); // made by
            u16(20); // needed
            u16(0x0800);
            u16(0);
            u16(DOS_TIME);
            u16(DOS_DATE);
            u32(f.crc);
            u32(f.data.length);
            u32(f.data.length);
            u16(f.name.length);
            u16(0); // extra
            u16(0); // comment
            u16(0); // disk
            u16(0); // internal attributes
            u32(0); // external attributes
            u32(f.offset);
            bytes(f.name);
        }
        const directorySize = pos - directory;
        u32(0x06054b50);
        u16(0);
        u16(0);
        u16(files.length);
        u16(files.length);
        u32(directorySize);
        u32(directory);
        u16(0);
        return out;
    }

    // ------------------------------------------------------------------
    // Word (.docx)
    // ------------------------------------------------------------------

    const NS = {
        w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
        r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
        a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
        pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
    };
    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    // US Letter with one-inch margins, in twentieths of a point: 6.5 inches of text.
    const TEXT_WIDTH = 9360;
    // An image is at most the text's width (6.5 inches, in EMUs); a pixel is 1/96 inch.
    const EMU_PER_PIXEL = 9525;
    const MAX_IMAGE_EMU = 6.5 * 914400;
    const INDENT_STEP = 360;
    const BULLETS = ['•', '◦', '▪'];
    const ORDERED_FORMATS = ['decimal', 'lowerLetter', 'lowerRoman'];
    const IMAGE_TYPES = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif' };

    // Characters XML 1.0 can't hold at all.
    const XML_INVALID = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;

    function xmlEscape(text) {
        return String(text)
            .replace(XML_INVALID, '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', times: '×' };

    /** Text as it reads: HTML character references decoded, as the rendered view shows them. */
    function decodeEntities(text) {
        return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, ref) => {
            if (ref[0] === '#') {
                const code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
                try {
                    return code > 0 ? String.fromCodePoint(code) : match;
                } catch (_) {
                    return match;
                }
            }
            const named = ENTITIES[ref.toLowerCase()];
            return named === undefined ? match : named;
        });
    }

    /** The text of some HTML, its tags left out. */
    function htmlText(html) {
        return decodeEntities(String(html)
            .replace(/<!--[\s\S]*?-->/g, '')
            // A script or a style sheet isn't text the reader sees.
            .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, '\n')
            .replace(/<[^>]*>/g, ''));
    }

    /**
     * A heading's bookmark, and the name an in-document link (`#anchor`) goes to: GitHub's slug
     * (as the rendered view's heading ids), in the letters, digits and underscores Word allows,
     * at most 40 of them.
     */
    function bookmarkName(slug) {
        const name = '_' + String(slug).replace(/[^\p{L}\p{N}_]/gu, '_');
        return name.slice(0, 40);
    }

    function slugify(text) {
        return String(text)
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s_-]/gu, '')
            .replace(/\s/g, '-');
    }

    /** Plain text of inline tokens (a heading's, for its slug). */
    function inlineText(tokens) {
        let text = '';
        for (const token of tokens || []) {
            if (token.tokens) text += inlineText(token.tokens);
            else if (token.type === 'html') text += '';
            else if (token.type === 'br') text += ' ';
            else if (typeof token.text === 'string') text += decodeEntities(token.text);
        }
        return text;
    }

    /** Every image destination in the document's tokens (as written), each once, in order. */
    function imageSources(tokens) {
        const found = [];
        const seen = new Set();
        const visit = (list) => {
            for (const token of list || []) {
                if (token.type === 'image' && token.href && !seen.has(token.href)) {
                    seen.add(token.href);
                    found.push(token.href);
                }
                if (token.tokens) visit(token.tokens);
                if (token.items) visit(token.items);
                if (token.type === 'table') {
                    for (const cell of token.header) visit(cell.tokens);
                    for (const row of token.rows) for (const cell of row) visit(cell.tokens);
                }
            }
        };
        visit(tokens);
        return found;
    }

    /**
     * A Word document of the markdown `tokens` (marked.lexer's), titled `title`. `images` maps
     * an image's destination as written to { data (Uint8Array), type ('png' | 'jpeg' | 'gif'),
     * width, height (pixels) }; an image it doesn't have shows its alt text instead. Returns the
     * .docx's bytes (a Uint8Array).
     */
    function docx(tokens, { title = '', images = new Map() } = {}) {
        const rels = [
            { id: 'rId1', type: `${REL}/styles`, target: 'styles.xml' },
            { id: 'rId2', type: `${REL}/numbering`, target: 'numbering.xml' },
        ];
        const media = [];
        const mediaFor = new Map();
        const linkRels = new Map();
        // Numbered lists: each starts its own count ({ id, level, start }); bullets share num 1.
        const orderedNums = [];
        const usedSlugs = new Set();
        // slug -> its bookmark, each one different although bookmarkName cuts them short.
        const bookmarks = new Map();
        const usedBookmarks = new Set();
        let drawingId = 0;
        let bookmarkId = 0;

        function relFor(href) {
            if (!linkRels.has(href)) {
                const id = `rId${rels.length + 1}`;
                rels.push({ id, type: `${REL}/hyperlink`, target: href, external: true });
                linkRels.set(href, id);
            }
            return linkRels.get(href);
        }

        function imageRel(href) {
            const image = images.get(href);
            if (!image || !IMAGE_TYPES[image.type]) return null;
            if (!mediaFor.has(href)) {
                const name = `image${media.length + 1}.${image.type === 'jpeg' ? 'jpeg' : image.type}`;
                const id = `rId${rels.length + 1}`;
                rels.push({ id, type: `${REL}/image`, target: `media/${name}` });
                media.push({ name, data: image.data });
                mediaFor.set(href, { id, image });
            }
            return mediaFor.get(href);
        }

        // --- runs ---

        function rPr(style) {
            let out = '';
            if (style.code) out += '<w:rStyle w:val="CodeChar"/>';
            else if (style.link) out += '<w:rStyle w:val="Hyperlink"/>';
            if (style.bold) out += '<w:b/><w:bCs/>';
            if (style.italic) out += '<w:i/><w:iCs/>';
            if (style.strike) out += '<w:strike/>';
            if (style.color) out += `<w:color w:val="${style.color}"/>`;
            return out ? `<w:rPr>${out}</w:rPr>` : '';
        }

        /** Runs of `text`: tabs and (in code) line breaks as Word's own, not as characters. */
        function textRuns(text, style, { keepBreaks = false } = {}) {
            let source = String(text).replace(/\r\n?/g, '\n');
            if (!keepBreaks) source = source.replace(/\n/g, ' ');
            if (source === '') return '';
            let body = '';
            const lines = source.split('\n');
            lines.forEach((line, i) => {
                if (i > 0) body += '<w:br/>';
                line.split('\t').forEach((part, j) => {
                    if (j > 0) body += '<w:tab/>';
                    if (part) body += `<w:t xml:space="preserve">${xmlEscape(part)}</w:t>`;
                });
            });
            return `<w:r>${rPr(style)}${body}</w:r>`;
        }

        function imageRun(token) {
            const found = imageRel(token.href);
            const alt = token.text || '';
            if (!found) {
                // No picture to put in: its alt text in its place, linked when it's on the web.
                const label = `[${alt || 'image'}]`;
                if (/^https?:/i.test(token.href)) {
                    return `<w:hyperlink r:id="${relFor(token.href)}" w:history="1">${textRuns(label, { link: true })}</w:hyperlink>`;
                }
                return textRuns(label, { italic: true, color: '666666' });
            }
            const { id, image } = found;
            let cx = Math.max(1, Math.round((image.width || 1) * EMU_PER_PIXEL));
            let cy = Math.max(1, Math.round((image.height || 1) * EMU_PER_PIXEL));
            if (cx > MAX_IMAGE_EMU) {
                cy = Math.round(cy * MAX_IMAGE_EMU / cx);
                cx = MAX_IMAGE_EMU;
            }
            const n = ++drawingId;
            const descr = xmlEscape(alt);
            return '<w:r><w:drawing>'
                + '<wp:inline distT="0" distB="0" distL="0" distR="0">'
                + `<wp:extent cx="${cx}" cy="${cy}"/>`
                + `<wp:docPr id="${n}" name="Picture ${n}" descr="${descr}"/>`
                + '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
                + '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
                + '<pic:pic>'
                + `<pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}" descr="${descr}"/><pic:cNvPicPr/></pic:nvPicPr>`
                + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
                + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
                + '</pic:pic></a:graphicData></a:graphic>'
                + '</wp:inline></w:drawing></w:r>';
        }

        /** Runs for inline tokens, `style` the formatting they're inside. */
        function inline(tokens, style = {}) {
            let out = '';
            for (const token of tokens || []) {
                switch (token.type) {
                    case 'text':
                    case 'escape':
                        out += token.tokens ? inline(token.tokens, style) : textRuns(decodeEntities(token.text), style);
                        break;
                    case 'strong':
                        out += inline(token.tokens, { ...style, bold: true });
                        break;
                    case 'em':
                        out += inline(token.tokens, { ...style, italic: true });
                        break;
                    case 'del':
                        out += inline(token.tokens, { ...style, strike: true });
                        break;
                    case 'codespan':
                        // As written: the rendered view shows `&amp;` in code as it is.
                        out += textRuns(token.text, { ...style, code: true });
                        break;
                    case 'br':
                        out += '<w:r><w:br/></w:r>';
                        break;
                    case 'link': {
                        const runs = inline(token.tokens, { ...style, link: true });
                        const href = token.href || '';
                        if (href.startsWith('#') && href.length > 1) {
                            out += `<w:hyperlink w:anchor="${xmlEscape(bookmarkFor(safeDecode(href.slice(1))))}" w:history="1">${runs}</w:hyperlink>`;
                        } else if (/^(https?|mailto|ftp):/i.test(href)) {
                            out += `<w:hyperlink r:id="${relFor(href)}" w:history="1">${runs}</w:hyperlink>`;
                        } else {
                            // A relative link has nowhere to go from a .docx: its text alone.
                            out += inline(token.tokens, style);
                        }
                        break;
                    }
                    case 'image':
                        out += imageRun(token);
                        break;
                    case 'html':
                        if (/^<br\s*\/?>$/i.test(token.text.trim())) out += '<w:r><w:br/></w:r>';
                        // Other tags are markup: what's between them comes as text tokens.
                        break;
                    case 'checkbox':
                        out += textRuns(token.checked ? '☒ ' : '☐ ', style);
                        break;
                    default:
                        if (token.tokens) out += inline(token.tokens, style);
                        else if (typeof token.text === 'string') out += textRuns(decodeEntities(token.text), style);
                }
            }
            return out;
        }

        // --- paragraphs ---

        /**
         * A paragraph. `p`: { style, num ({ id, level }), indent (twips), quote (depth), jc,
         * border ('bottom'), runs, keepNext }.
         */
        function paragraph(p) {
            let pr = '';
            if (p.style) pr += `<w:pStyle w:val="${p.style}"/>`;
            if (p.keepNext) pr += '<w:keepNext/>';
            if (p.num) pr += `<w:numPr><w:ilvl w:val="${p.num.level}"/><w:numId w:val="${p.num.id}"/></w:numPr>`;
            if (p.quote) {
                pr += '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="EF7F63"/></w:pBdr>';
            } else if (p.border === 'bottom') {
                pr += '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C8CCD4"/></w:pBdr>';
            }
            if (p.indent) {
                pr += p.num
                    ? `<w:ind w:left="${p.indent}" w:hanging="${INDENT_STEP}"/>`
                    : `<w:ind w:left="${p.indent}"/>`;
            }
            if (p.jc) pr += `<w:jc w:val="${p.jc}"/>`;
            return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${p.runs || ''}</w:p>`;
        }

        /**
         * Blocks for `tokens`. `ctx`: { indent (twips), quote (depth), first (paragraph
         * properties for the first paragraph only: a list item's number), tight }.
         */
        function blocks(tokens, ctx = { indent: 0, quote: 0 }) {
            let out = '';
            let first = ctx.first || null;
            // A task's box, put before the item's first text.
            let box = '';
            const take = () => {
                const props = first;
                first = null;
                return props;
            };
            const quoteStyle = (extra) => ({
                indent: ctx.indent || undefined,
                quote: ctx.quote,
                style: ctx.quote ? 'Quote' : undefined,
                ...extra,
            });

            for (const token of tokens || []) {
                switch (token.type) {
                    case 'space':
                    case 'def':
                        break;
                    case 'checkbox':
                        box = textRuns(token.checked ? '☒ ' : '☐ ', {});
                        break;
                    case 'heading': {
                        const level = Math.min(Math.max(token.depth, 1), 6);
                        const slug = uniqueSlug(inlineText(token.tokens));
                        const id = bookmarkId++;
                        const name = xmlEscape(bookmarkFor(slug));
                        const runs = `<w:bookmarkStart w:id="${id}" w:name="${name}"/>${inline(token.tokens)}<w:bookmarkEnd w:id="${id}"/>`;
                        out += paragraph({ ...take(), style: `Heading${level}`, indent: ctx.indent || undefined, runs });
                        break;
                    }
                    case 'paragraph':
                    case 'text': {
                        const runs = box + (token.tokens ? inline(token.tokens) : textRuns(decodeEntities(token.text)));
                        box = '';
                        const props = take();
                        out += paragraph({ ...quoteStyle(), ...(props || {}), style: props && props.style ? props.style : (ctx.quote ? 'Quote' : (ctx.tight ? 'ListParagraph' : undefined)), runs });
                        break;
                    }
                    case 'code': {
                        const props = take();
                        if (props) out += paragraph({ ...props, runs: '' });
                        out += paragraph({ style: 'Code', indent: ctx.indent || undefined, runs: textRuns(token.text.replace(/\n$/, ''), { code: false }, { keepBreaks: true }) });
                        break;
                    }
                    case 'blockquote':
                        out += blocks(token.tokens, { indent: ctx.indent, quote: ctx.quote + 1, first: take(), tight: false, listLevel: ctx.listLevel });
                        break;
                    case 'list':
                        out += list(token, ctx, take());
                        break;
                    case 'table':
                        if (first) out += paragraph({ ...take(), runs: '' });
                        out += table(token, ctx);
                        break;
                    case 'hr':
                        out += paragraph({ ...(take() || {}), border: 'bottom', indent: ctx.indent || undefined });
                        break;
                    case 'html': {
                        const text = htmlText(token.text).replace(/\n{2,}/g, '\n').trim();
                        if (text) out += paragraph({ ...quoteStyle(), ...(take() || {}), runs: textRuns(text, {}, { keepBreaks: true }) });
                        break;
                    }
                    default:
                        if (token.tokens) out += blocks(token.tokens, { ...ctx, first: take() });
                        else if (typeof token.text === 'string' && token.text.trim()) {
                            out += paragraph({ ...quoteStyle(), ...(take() || {}), runs: textRuns(decodeEntities(token.text)) });
                        }
                }
            }
            // An item with nothing in it still shows its bullet (or its box).
            if (first) out += paragraph({ ...first, runs: box });
            return out;
        }

        /** The bookmark of the heading `slug`, the same for its heading and the links to it. */
        function bookmarkFor(slug) {
            let name = bookmarks.get(slug);
            if (name !== undefined) return name;
            name = bookmarkName(slug);
            for (let n = 1; usedBookmarks.has(name); n++) {
                const tail = `_${n}`;
                name = bookmarkName(slug).slice(0, 40 - tail.length) + tail;
            }
            bookmarks.set(slug, name);
            usedBookmarks.add(name);
            return name;
        }

        function uniqueSlug(text) {
            const base = slugify(text) || 'section';
            let slug = base;
            for (let n = 1; usedSlugs.has(slug); n++) slug = `${base}-${n}`;
            usedSlugs.add(slug);
            return slug;
        }

        /** A list: numbered or bulleted paragraphs, nested lists a level further in. */
        function list(token, ctx, leading) {
            let out = '';
            if (leading) out += paragraph({ ...leading, runs: '' });
            const level = ctx.listLevel === undefined ? 0 : ctx.listLevel + 1;
            const wordLevel = Math.min(level, 8);
            let num;
            if (token.ordered) {
                const start = Number.isFinite(Number(token.start)) && token.start !== '' ? Number(token.start) : 1;
                num = { id: 2 + orderedNums.length, level: wordLevel };
                orderedNums.push({ id: num.id, level: wordLevel, start });
            } else {
                num = { id: 1, level: wordLevel };
            }
            const indent = (ctx.indent || 0) + 2 * INDENT_STEP;
            for (const item of token.items) {
                // A task's box is its marker, as on screen: no bullet before it.
                const first = item.task
                    ? { indent, style: 'ListParagraph' }
                    : { indent, num, style: 'ListParagraph' };
                out += blocks(item.tokens, {
                    indent,
                    quote: ctx.quote,
                    first,
                    tight: !item.loose,
                    listLevel: level,
                });
            }
            return out;
        }

        function table(token, ctx) {
            const columns = token.header.length || 1;
            const available = TEXT_WIDTH - (ctx.indent || 0);
            const width = Math.floor(available / columns);
            const align = (a) => (a === 'center' ? 'center' : a === 'right' ? 'right' : undefined);
            const border = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="C8CCD4"/>`;
            const cell = (c, i, header) => {
                const shade = header ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F5F7"/>' : '';
                const runs = inline(c.tokens, header ? { bold: true } : {});
                return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shade}</w:tcPr>`
                    + paragraph({ style: 'TableText', jc: align(token.align[i]), runs })
                    + '</w:tc>';
            };
            let out = '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>';
            if (ctx.indent) out += `<w:tblInd w:w="${ctx.indent}" w:type="dxa"/>`;
            out += `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>`;
            out += '<w:tblLayout w:type="autofit"/>';
            out += '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>';
            out += '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>';
            out += '</w:tblPr><w:tblGrid>';
            for (let i = 0; i < columns; i++) out += `<w:gridCol w:w="${width}"/>`;
            out += '</w:tblGrid>';
            out += `<w:tr><w:trPr><w:tblHeader/></w:trPr>${token.header.map((c, i) => cell(c, i, true)).join('')}</w:tr>`;
            for (const row of token.rows) {
                out += `<w:tr>${row.map((c, i) => cell(c, i, false)).join('')}</w:tr>`;
            }
            out += '</w:tbl>';
            // Word runs two tables (or a table and the end of the document) together otherwise.
            out += paragraph({ style: 'TableAfter', runs: '' });
            return out;
        }

        const body = blocks(tokens) || paragraph({ runs: '' });

        const documentXml = XML_HEAD
            + `<w:document xmlns:w="${NS.w}" xmlns:r="${NS.r}" xmlns:wp="${NS.wp}" xmlns:a="${NS.a}" xmlns:pic="${NS.pic}">`
            + `<w:body>${body}`
            + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>'
            + '</w:body></w:document>';

        const relsXml = XML_HEAD
            + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
            + rels.map(r => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xmlEscape(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')
            + '</Relationships>';

        const usedTypes = [...new Set(media.map(m => m.name.split('.').pop()))];
        const contentTypes = XML_HEAD
            + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            + '<Default Extension="xml" ContentType="application/xml"/>'
            + usedTypes.map(ext => `<Default Extension="${ext}" ContentType="${IMAGE_TYPES[ext]}"/>`).join('')
            + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            + '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
            + '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>'
            + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
            + '</Types>';

        const packageRels = XML_HEAD
            + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>`
            + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            + '</Relationships>';

        const coreXml = XML_HEAD
            + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            + `<dc:title>${xmlEscape(title || 'Untitled')}</dc:title>`
            + '<dc:creator>Markydowny</dc:creator>'
            + '</cp:coreProperties>';

        return zip([
            { name: '[Content_Types].xml', data: contentTypes },
            { name: '_rels/.rels', data: packageRels },
            { name: 'docProps/core.xml', data: coreXml },
            { name: 'word/document.xml', data: documentXml },
            { name: 'word/_rels/document.xml.rels', data: relsXml },
            { name: 'word/styles.xml', data: stylesXml() },
            { name: 'word/numbering.xml', data: numberingXml(orderedNums) },
            ...media.map(m => ({ name: `word/media/${m.name}`, data: m.data })),
        ]);
    }

    function safeDecode(text) {
        try {
            return decodeURIComponent(text);
        } catch (_) {
            return text;
        }
    }

    function stylesXml() {
        const heading = (level, size, extra = '') => `<w:style w:type="paragraph" w:styleId="Heading${level}">`
            + `<w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>`
            + `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${level <= 2 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${level - 1}"/></w:pPr>`
            + `<w:rPr><w:b/><w:bCs/>${extra}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
        const mono = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="Consolas" w:cs="Consolas"/>';
        return XML_HEAD
            + `<w:styles xmlns:w="${NS.w}">`
            + '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:color w:val="1D2635"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>'
            + '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
            + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
            + heading(1, 40)
            + heading(2, 32)
            + heading(3, 26)
            + heading(4, 23)
            + heading(5, 21, '<w:caps/><w:color w:val="5D6879"/>')
            + heading(6, 21, '<w:caps/><w:color w:val="5D6879"/>')
            + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:contextualSpacing/></w:pPr></w:style>'
            + '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="29"/><w:qFormat/><w:pPr><w:ind w:left="240"/></w:pPr><w:rPr><w:color w:val="5D6879"/></w:rPr></w:style>'
            + `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F4F5F7"/><w:spacing w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr>${mono}<w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>`
            + '<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="0"/></w:pPr></w:style>'
            + '<w:style w:type="paragraph" w:styleId="TableAfter"><w:name w:val="Table After"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:style>'
            + `<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr>${mono}<w:sz w:val="20"/><w:szCs w:val="20"/><w:shd w:val="clear" w:color="auto" w:fill="F4F5F7"/></w:rPr></w:style>`
            + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="2F5AA8"/><w:u w:val="single"/></w:rPr></w:style>'
            + '</w:styles>';
    }

    /** Bullets (num 1), and one numbering per numbered list so each counts from its own start. */
    function numberingXml(ordered) {
        const level = (ilvl, fmt, text) => `<w:lvl w:ilvl="${ilvl}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/>`
            + `<w:lvlText w:val="${xmlEscape(text)}"/><w:lvlJc w:val="left"/>`
            + `<w:pPr><w:ind w:left="${(ilvl + 1) * 2 * INDENT_STEP}" w:hanging="${INDENT_STEP}"/></w:pPr>`
            + (fmt === 'bullet' ? '<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:hint="default"/></w:rPr>' : '')
            + '</w:lvl>';
        let bullets = '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>';
        for (let i = 0; i < 9; i++) bullets += level(i, 'bullet', BULLETS[i % BULLETS.length]);
        bullets += '</w:abstractNum>';
        let numbers = '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>';
        for (let i = 0; i < 9; i++) numbers += level(i, ORDERED_FORMATS[i % ORDERED_FORMATS.length], `%${i + 1}.`);
        numbers += '</w:abstractNum>';
        let nums = '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
        for (const n of ordered) {
            nums += `<w:num w:numId="${n.id}"><w:abstractNumId w:val="1"/>`
                + `<w:lvlOverride w:ilvl="${n.level}"><w:startOverride w:val="${Math.max(0, Math.floor(n.start))}"/></w:lvlOverride></w:num>`;
        }
        return XML_HEAD + `<w:numbering xmlns:w="${NS.w}">${bullets}${numbers}${nums}</w:numbering>`;
    }

    /** Which of the picture formats a .docx holds `bytes` are, by their signature, or null. */
    function imageType(bytes) {
        if (!bytes || bytes.length < 4) return null;
        if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
        if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
        if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif';
        return null;
    }

    return {
        htmlDocument,
        crc32,
        zip,
        docx,
        imageSources,
        imageType,
        bookmarkName,
        decodeEntities,
    };
});
