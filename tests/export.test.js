const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { marked } = require('../js/vendor/marked.umd.js');
const core = require('../js/core.js');
const exporter = require('../js/export.js');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
const lib = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'lib.rs'), 'utf8');

/** Reads a stored (uncompressed) zip, as export.zip writes them: name -> Buffer. */
function unzip(bytes) {
    const buf = Buffer.from(bytes);
    const files = new Map();
    const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(end >= 0, 'no end of central directory');
    const count = buf.readUInt16LE(end + 10);
    let pos = buf.readUInt32LE(end + 16);
    for (let i = 0; i < count; i++) {
        assert.equal(buf.readUInt32LE(pos), 0x02014b50, 'central directory entry');
        const method = buf.readUInt16LE(pos + 10);
        const crc = buf.readUInt32LE(pos + 16);
        const size = buf.readUInt32LE(pos + 20);
        const nameLength = buf.readUInt16LE(pos + 28);
        const offset = buf.readUInt32LE(pos + 42);
        const name = buf.toString('utf8', pos + 46, pos + 46 + nameLength);
        assert.equal(method, 0);
        assert.equal(buf.readUInt32LE(offset), 0x04034b50, 'local header');
        const localName = buf.readUInt16LE(offset + 26);
        const localExtra = buf.readUInt16LE(offset + 28);
        const start = offset + 30 + localName + localExtra;
        const data = buf.subarray(start, start + size);
        assert.equal(exporter.crc32(data), crc, `crc of ${name}`);
        files.set(name, data);
        pos += 46 + nameLength;
    }
    return files;
}

/** Every element closed in order: enough to know Word won't call the XML broken. */
function assertWellFormed(xml, name) {
    const stack = [];
    const tags = xml.replace(/^<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<|>/g);
    for (const m of tags) {
        if (m[2] === undefined) assert.fail(`${name}: a stray "${m[0]}"`);
        if (m[4]) continue;
        if (m[1]) assert.equal(stack.pop(), m[2], `${name}: </${m[2]}> closes the wrong element`);
        else stack.push(m[2]);
    }
    assert.deepEqual(stack, [], `${name}: unclosed elements`);
}

function docxParts(markdown, options) {
    const files = unzip(exporter.docx(marked.lexer(markdown), options));
    for (const [name, data] of files) {
        if (/\.(xml|rels)$/.test(name)) assertWellFormed(data.toString('utf8'), name);
    }
    return files;
}

function documentXml(markdown, options) {
    return docxParts(markdown, options).get('word/document.xml').toString('utf8');
}

/** The text of every w:t in the paragraph holding `needle`. */
function paragraphWith(xml, needle) {
    const paragraph = xml.split('<w:p>').find(p => p.includes(needle));
    assert.ok(paragraph, `no paragraph with ${needle}`);
    return '<w:p>' + paragraph.split('</w:p>')[0] + '</w:p>';
}

const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
);

// ------------------------------------------------------------------
// Names
// ------------------------------------------------------------------

test('an export is named after the document, its markdown extension swapped', () => {
    assert.equal(core.exportName('README.md', 'html'), 'README.html');
    assert.equal(core.exportName('notes.markdown', 'docx'), 'notes.docx');
    assert.equal(core.exportName('v1.2 plan.MD', 'pdf'), 'v1.2 plan.pdf');
    assert.equal(core.exportName('LICENSE', 'docx'), 'LICENSE.docx');
    assert.equal(core.exportName('Untitled.md', 'html'), 'Untitled.html');
    assert.equal(core.exportName('', 'html'), 'Untitled.html');
    assert.equal(core.exportTitle('README.md'), 'README');
    assert.equal(core.exportTitle('  '), 'Untitled');
});

test('each format has its extension and file type', () => {
    assert.deepEqual(Object.keys(core.EXPORT_FORMATS).sort(), ['docx', 'html', 'pdf']);
    assert.equal(core.EXPORT_FORMATS.docx.mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    assert.equal(core.EXPORT_FORMATS.html.mime, 'text/html');
});

// ------------------------------------------------------------------
// HTML
// ------------------------------------------------------------------

test('the web page holds the document, its title and its styling, and needs nothing else', () => {
    const page = exporter.htmlDocument({ title: 'Notes <draft> & "more"', body: '<h1 id="hi">Hi</h1>\n<p>Text</p>' });
    assert.match(page, /^<!DOCTYPE html>\n<html lang="en">/);
    assert.match(page, /<meta charset="utf-8">/);
    assert.match(page, /<title>Notes &lt;draft&gt; &amp; &quot;more&quot;<\/title>/);
    assert.match(page, /<main>\n<h1 id="hi">Hi<\/h1>\n<p>Text<\/p>\n<\/main>/);
    assert.match(page, /<style>[\s\S]*prefers-color-scheme: dark[\s\S]*@media print[\s\S]*<\/style>/);
    // Nothing in it runs, whatever raw HTML the body holds.
    assert.match(page, /<meta http-equiv="Content-Security-Policy" content="script-src 'none'">/);
    // Offline: no stylesheet, script or font from anywhere.
    assert.doesNotMatch(page, /<link|<script|@import|url\(/);
});

// ------------------------------------------------------------------
// Zip
// ------------------------------------------------------------------

test('crc32 is the standard one', () => {
    assert.equal(exporter.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
    assert.equal(exporter.crc32(new Uint8Array(0)), 0);
});

test('a zip holds its entries byte for byte, UTF-8 names included', () => {
    const bytes = exporter.zip([
        { name: 'a.txt', data: 'hello' },
        { name: 'dir/ünïcode.bin', data: new Uint8Array([0, 1, 2, 255]) },
    ]);
    const files = unzip(bytes);
    assert.deepEqual([...files.keys()], ['a.txt', 'dir/ünïcode.bin']);
    assert.equal(files.get('a.txt').toString(), 'hello');
    assert.deepEqual([...files.get('dir/ünïcode.bin')], [0, 1, 2, 255]);
    // The same entries always zip to the same bytes.
    assert.deepEqual(exporter.zip([{ name: 'a.txt', data: 'hello' }]), exporter.zip([{ name: 'a.txt', data: 'hello' }]));
});

// ------------------------------------------------------------------
// Word
// ------------------------------------------------------------------

test('a .docx has the parts Word needs, all well formed', () => {
    const files = docxParts('# Title\n\nHello.\n', { title: 'README' });
    assert.deepEqual([...files.keys()].sort(), [
        '[Content_Types].xml',
        '_rels/.rels',
        'docProps/core.xml',
        'word/_rels/document.xml.rels',
        'word/document.xml',
        'word/numbering.xml',
        'word/styles.xml',
    ]);
    // The first entry is [Content_Types].xml, as some readers expect.
    const types = files.get('[Content_Types].xml').toString();
    assert.match(types, /PartName="\/word\/document\.xml" ContentType="application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document\.main\+xml"/);
    assert.match(files.get('_rels/.rels').toString(), /Target="word\/document\.xml"/);
    assert.match(files.get('docProps/core.xml').toString(), /<dc:title>README<\/dc:title>/);
    const doc = files.get('word/document.xml').toString();
    assert.match(doc, /<w:body>[\s\S]*<w:sectPr>[\s\S]*<\/w:sectPr><\/w:body>/);
});

test('an empty document is still a document', () => {
    const doc = documentXml('', {});
    assert.match(doc, /<w:body><w:p><\/w:p><w:sectPr>/);
});

test('headings use Word\'s heading styles, with bookmarks links can go to', () => {
    const doc = documentXml('# Intro\n\n### Deep *down*\n\n# Intro\n\nSee [the intro](#intro-1).\n');
    assert.match(paragraphWith(doc, '>Intro<'), /<w:pStyle w:val="Heading1"\/>.*w:name="_intro".*>Intro</);
    const deep = paragraphWith(doc, '>Deep <');
    assert.match(deep, /<w:pStyle w:val="Heading3"\/>/);
    assert.match(deep, /<w:i\/>.*>down</);
    // The second "Intro" is #intro-1, as on screen.
    assert.match(doc, /w:name="_intro_1"/);
    assert.match(paragraphWith(doc, 'the intro'), /<w:hyperlink w:anchor="_intro_1" w:history="1">/);
});

test('bold, italic, strikethrough, code and line breaks become Word formatting', () => {
    const doc = documentXml('Plain **bold** _it_ ~~gone~~ `a<b && &amp;` end  \nnext<br>last\n');
    const p = paragraphWith(doc, 'Plain');
    assert.match(p, /<w:r><w:rPr><w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">bold<\/w:t><\/w:r>/);
    assert.match(p, /<w:rPr><w:i\/><w:iCs\/><\/w:rPr><w:t xml:space="preserve">it</);
    assert.match(p, /<w:rPr><w:strike\/><\/w:rPr><w:t xml:space="preserve">gone</);
    // Code is as written, escaped for XML once.
    assert.match(p, /<w:rStyle w:val="CodeChar"\/><\/w:rPr><w:t xml:space="preserve">a&lt;b &amp;&amp; &amp;amp;<\/w:t>/);
    assert.equal((p.match(/<w:br\/>/g) || []).length, 2);
});

test('text reads as on screen: entities decoded, soft line breaks as spaces', () => {
    const doc = documentXml('Fish &amp; chips &copy; 2026\nnext line\n');
    assert.match(doc, /Fish &amp; chips © 2026 next line/);
});

test('links to the web are hyperlinks; relative links keep their text', () => {
    const files = docxParts('[site](https://example.com/a?b=1&c=2) and [mail](mailto:me@example.com) and [doc](other.md)\n');
    const doc = files.get('word/document.xml').toString();
    const rels = files.get('word/_rels/document.xml.rels').toString();
    const id = doc.match(/<w:hyperlink r:id="(rId\d+)" w:history="1"><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/><\/w:rPr><w:t xml:space="preserve">site</)[1];
    assert.match(rels, new RegExp(`Id="${id}" Type="[^"]*/hyperlink" Target="https://example.com/a\\?b=1&amp;c=2" TargetMode="External"`));
    assert.match(rels, /Target="mailto:me@example.com" TargetMode="External"/);
    assert.doesNotMatch(rels, /other\.md/);
    assert.match(doc, /<w:t xml:space="preserve">doc<\/w:t>/);
});

test('lists are numbered and bulleted lists, nested a level in, each numbered list from its start', () => {
    const files = docxParts('- one\n- two\n  1. sub\n  2. sub two\n\n3. three\n4. four\n');
    const doc = files.get('word/document.xml').toString();
    assert.match(paragraphWith(doc, '>one<'), /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="1"\/><\/w:numPr>/);
    assert.match(paragraphWith(doc, '>sub<'), /<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="2"\/><\/w:numPr>/);
    assert.match(paragraphWith(doc, '>three<'), /<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="3"\/><\/w:numPr>/);
    const numbering = files.get('word/numbering.xml').toString();
    assert.match(numbering, /<w:num w:numId="1"><w:abstractNumId w:val="0"\/><\/w:num>/);
    assert.match(numbering, /<w:num w:numId="2"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="1"><w:startOverride w:val="1"\/>/);
    assert.match(numbering, /<w:num w:numId="3"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/>/);
    assert.match(numbering, /<w:numFmt w:val="bullet"\/><w:lvlText w:val="•"\/>/);
    assert.match(numbering, /<w:numFmt w:val="decimal"\/><w:lvlText w:val="%1."\/>/);
});

test('a task list shows its boxes, ticked or not, in place of bullets', () => {
    const doc = documentXml('- [x] done\n- [ ] todo\n');
    const done = paragraphWith(doc, '>done<');
    assert.match(done, /☒ /);
    assert.doesNotMatch(done, /<w:numPr>/);
    assert.match(paragraphWith(doc, '>todo<'), /☐ /);
});

test('a code block keeps its lines and tabs, in the Code style', () => {
    const doc = documentXml('```js\nif (a < b) {\n\treturn;\n}\n```\n');
    const p = paragraphWith(doc, 'Code');
    assert.match(p, /<w:pStyle w:val="Code"\/>/);
    assert.match(p, /if \(a &lt; b\) \{<\/w:t><w:br\/><w:tab\/><w:t xml:space="preserve">return;<\/w:t><w:br\/><w:t xml:space="preserve">\}/);
});

test('quotes are indented with a rule beside them; rules are lines', () => {
    const doc = documentXml('> Quoted **text**\n\n---\n');
    const quote = paragraphWith(doc, 'Quoted');
    assert.match(quote, /<w:pStyle w:val="Quote"\/>.*<w:pBdr><w:left /);
    assert.match(doc, /<w:p><w:pPr><w:pBdr><w:bottom w:val="single"/);
});

test('a table is a Word table, its header row repeated and bold, its alignment kept', () => {
    const doc = documentXml('| Name | Count |\n| :- | -: |\n| a & b | 2 |\n| `c` | |\n');
    assert.match(doc, /<w:tbl><w:tblPr>/);
    assert.equal((doc.match(/<w:gridCol /g) || []).length, 2);
    assert.match(doc, /<w:tr><w:trPr><w:tblHeader\/><\/w:trPr>/);
    assert.equal((doc.match(/<w:tr>/g) || []).length, 3);
    assert.match(doc, /<w:b\/><w:bCs\/><\/w:rPr><w:t xml:space="preserve">Count</);
    assert.match(doc, /<w:jc w:val="right"\/><\/w:pPr><w:r><w:t xml:space="preserve">2</);
    assert.match(doc, />a &amp; b</);
    // An empty cell still holds a paragraph, as Word requires.
    assert.match(doc, /<w:tc><w:tcPr><w:tcW [^>]*\/><\/w:tcPr><w:p><w:pPr><w:pStyle w:val="TableText"\/><w:jc w:val="right"\/><\/w:pPr><\/w:p><\/w:tc>/);
});

test('images it has go in as pictures, no wider than the page; others show their alt text', () => {
    const images = new Map([['img/dot.png', { data: new Uint8Array(PNG), type: 'png', width: 1200, height: 600 }]]);
    const markdown = '![A dot](img/dot.png)\n\n![Again](img/dot.png)\n\n![Missing](nowhere.png)\n\n![Remote](https://example.com/x.png)\n';
    const files = docxParts(markdown, { images });
    assert.deepEqual(exporter.imageSources(marked.lexer(markdown)), ['img/dot.png', 'nowhere.png', 'https://example.com/x.png']);
    assert.deepEqual([...files.get('word/media/image1.png')], [...PNG]);
    assert.equal(files.has('word/media/image2.png'), false, 'the same picture goes in once');
    assert.match(files.get('[Content_Types].xml').toString(), /<Default Extension="png" ContentType="image\/png"\/>/);
    const doc = files.get('word/document.xml').toString();
    const rels = files.get('word/_rels/document.xml.rels').toString();
    const id = doc.match(/<a:blip r:embed="(rId\d+)"\/>/)[1];
    assert.match(rels, new RegExp(`Id="${id}" Type="[^"]*/image" Target="media/image1.png"`));
    // 6.5 inches wide at most, the height in proportion.
    assert.match(doc, /<wp:extent cx="5943600" cy="2971800"\/>/);
    assert.match(doc, /descr="A dot"/);
    assert.equal((doc.match(/<w:drawing>/g) || []).length, 2);
    assert.match(doc, /<w:t xml:space="preserve">\[Missing\]<\/w:t>/);
    assert.match(paragraphWith(doc, '[Remote]'), /<w:hyperlink r:id="rId\d+"/);
});

test('raw HTML gives its text, and characters XML can\'t hold are left out', () => {
    const doc = documentXml('<div class="note">\nHello &amp; <b>bye</b>\n</div>\n\nbell\u0007 here\n');
    assert.match(doc, /Hello &amp; bye/);
    assert.doesNotMatch(doc, /class=|<b>/);
    assert.match(doc, />bell here</);
});

test('raw HTML\'s style sheets and scripts are not text in the document', () => {
    const doc = documentXml('<style>\n.note { color: red }\n</style>\n\n<SCRIPT>alert(1)</SCRIPT>\n\nAfter\n');
    assert.doesNotMatch(doc, /color: red|alert/);
    assert.match(doc, />After</);
});

test('long headings that start alike still get bookmarks of their own', () => {
    const long = 'a really long heading that goes on and on';
    const doc = documentXml(`# ${long} one\n\n# ${long} two\n\n[to two](#${long.replace(/ /g, '-')}-two)\n`);
    const names = [...doc.matchAll(/w:bookmarkStart w:id="\d+" w:name="([^"]+)"/g)].map(m => m[1]);
    assert.equal(names.length, 2);
    assert.notEqual(names[0], names[1]);
    assert.ok(names.every(n => n.length <= 40));
    assert.match(paragraphWith(doc, 'to two'), new RegExp(`w:anchor="${names[1]}"`));
});

test('a list in a quote in a list is a level further in', () => {
    const doc = documentXml('- outer\n\n  > - inner\n');
    assert.match(paragraphWith(doc, '>inner<'), /<w:ilvl w:val="1"\/>/);
});

test('a picture\'s format is told by its first bytes', () => {
    assert.equal(exporter.imageType(new Uint8Array(PNG)), 'png');
    assert.equal(exporter.imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0])), 'jpeg');
    assert.equal(exporter.imageType(new TextEncoder().encode('GIF89a')), 'gif');
    assert.equal(exporter.imageType(new TextEncoder().encode('<svg xmlns=')), null);
    assert.equal(exporter.imageType(new Uint8Array([1])), null);
});

// ------------------------------------------------------------------
// The page and the app
// ------------------------------------------------------------------

test('Export sits in the top bar, hidden until a document is open, with its three formats', () => {
    const topbar = html.match(/<header class="topbar">([\s\S]*?)<\/header>/)[1];
    assert.match(topbar, /<div class="export-wrap" id="exportWrap" hidden>/);
    assert.match(topbar, /<button class="btn btn-ghost export-button" id="exportButton" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="exportMenu"/);
    const menu = topbar.match(/<div class="tool-menu export-menu" id="exportMenu" role="menu" aria-label="Export" hidden>([\s\S]*?)<\/div>/)[1];
    assert.deepEqual([...menu.matchAll(/data-export="(\w+)"/g)].map(m => m[1]), ['html', 'pdf', 'docx']);
    assert.match(app, /exportWrap\.hidden = false;/);
    assert.match(app, /exportWrap\.hidden = true;/);
});

test('export.js is loaded on the first export, never with the page', () => {
    assert.doesNotMatch(html, /<script src="js\/export\.js">/);
    assert.match(app, /const EXPORT_SRC = 'js\/export\.js';/);
    assert.match(app, /loadScript\(EXPORT_SRC, 'MarkyExport'\)/);
});

test('on paper, only the document shows, in light colours', () => {
    assert.match(html, /<article class="markdown-content print-content" id="printContent" aria-hidden="true"><\/article>\s*<script src="js\/vendor\/marked\.umd\.js">/);
    const print = html.slice(html.lastIndexOf('@media print'));
    assert.match(print, /body\.print-document > :not\(#printContent\) \{\s*display: none !important;/);
    assert.match(print, /body\.print-document #printContent \{\s*display: block !important;/);
    assert.match(print, /--bg: #ffffff;/);
    // After the dark colours, so they win on paper.
    assert.ok(html.lastIndexOf('@media print') > html.lastIndexOf('prefers-color-scheme: dark'));
    assert.match(app, /window\.addEventListener\('beforeprint'/);
});

test('the app has File > Export, handled by the front window\'s page', () => {
    assert.match(lib, /const EXPORT_MENU_PREFIX: &str = "export:";/);
    for (const [id, label] of [['html', 'HTML…'], ['pdf', 'PDF…'], ['docx', 'Word Document…']]) {
        assert.match(lib, new RegExp(`format!\\("\\{EXPORT_MENU_PREFIX\\}${id}"\\), "${label}"\\)`));
    }
    assert.match(lib, /app\.emit_to\(label\.as_str\(\), EXPORT_EVENT, format\)/);
    assert.match(lib, /export_document,\n\s*print_document,/);
    assert.match(app, /tauri\.event\.listen\('export', \(event\) => exportDocument\(event\.payload\)\)/);
    // The bytes as the raw body, what to do with them in a header the command reads.
    assert.match(app, /invoke\('export_document', bytes, \{ headers: \{ 'x-markydowny-export': request \} \}\)/);
    assert.match(lib, /const EXPORT_HEADER: &str = "x-markydowny-export";/);
    assert.match(app, /invoke\('print_document'\)/);
});

test('the app may read its own image files for an export', () => {
    const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const connect = conf.app.security.csp['connect-src'];
    assert.match(connect, /(^| )asset:( |$)/);
    assert.match(connect, /http:\/\/asset\.localhost/);
});
