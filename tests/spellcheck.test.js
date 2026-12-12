// The browser's spellcheck in the editor: on by default, turned off and on from the More menu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js', 'vendor', 'codemirror.js'), 'utf8'), context);
const cm = context.MarkyCodeMirror;

/** Enough of an EditorView for setSpellcheck: a state that dispatched transactions update. */
function fakeView(state) {
    return { state, dispatch(spec) { this.state = this.state.update(spec).state; } };
}

/** The content attributes the editor would put on its text, merged as CodeMirror merges them. */
function contentAttrs(state) {
    return Object.assign({}, ...state.facet(cm.EditorView.contentAttributes).filter(attrs => typeof attrs === 'object'));
}

test('spellcheck is on by default, as before the toggle', () => {
    const state = cm.createState('Teh text');
    assert.equal(cm.spellcheckOn(state), true);
    assert.equal(contentAttrs(state).spellcheck, 'true');
    assert.equal(contentAttrs(state)['aria-label'], 'Markdown source');
});

test('an editor can start with spellcheck off', () => {
    const state = cm.createState('Teh text', { spellcheck: false });
    assert.equal(cm.spellcheckOn(state), false);
    assert.equal(contentAttrs(state).spellcheck, 'false');
});

test('setSpellcheck turns it off and on again, leaving the text, selection and history alone', () => {
    for (const mode of ['rich', 'markdown']) {
        let state = cm.createState('Teh text', { mode });
        state = state.update({ changes: { from: 0, insert: '# ' }, selection: { anchor: 4 } }).state;
        const view = fakeView(state);
        cm.setSpellcheck(view, false);
        assert.equal(cm.spellcheckOn(view.state), false, `${mode}: off`);
        assert.equal(contentAttrs(view.state).spellcheck, 'false');
        assert.equal(view.state.doc.toString(), '# Teh text');
        assert.equal(view.state.selection.main.head, 4);
        assert.equal(cm.undoDepth(view.state), 1, 'the toggle is not an undo step');
        // Switching the view keeps it as it is.
        cm.setMode(view, mode === 'rich' ? 'markdown' : 'rich');
        assert.equal(cm.spellcheckOn(view.state), false, `${mode}: still off after a mode switch`);
        // Typing keeps it as it is.
        view.dispatch({ changes: { from: view.state.doc.length, insert: '!' } });
        assert.equal(cm.spellcheckOn(view.state), false, `${mode}: still off after typing`);
        cm.setSpellcheck(view, true);
        assert.equal(cm.spellcheckOn(view.state), true, `${mode}: on again`);
        assert.equal(contentAttrs(view.state).spellcheck, 'true');
    }
});

test('the More menu has a Spellcheck checkbox, checked, shown at every width', () => {
    const menu = html.match(/<div class="tool-menu" id="moreMenu"[^>]*>([\s\S]*?)\n {20}<\/div>\n/);
    assert.ok(menu, 'the More menu');
    const item = menu[1].match(/<button[^>]*data-command="spellcheck"[^>]*>Spellcheck<\/button>/);
    assert.ok(item, 'a Spellcheck item');
    assert.match(item[0], /role="menuitemcheckbox"/);
    assert.match(item[0], /aria-checked="true"/);
    assert.doesNotMatch(item[0], /data-overflow-item/);
    // The rest copy toolbar buttons, so they're there only at narrow widths, as is the button
    // they're on at wide widths.
    for (const other of menu[1].match(/<(?:button|div)[^>]*>/g)) {
        if (!/data-command="spellcheck"/.test(other)) assert.match(other, /data-overflow-item/, other);
    }
    assert.match(html, /\.tool-menu \[data-overflow-item\] \{\s*display: none;/);
    assert.doesNotMatch(html, /\.tool-more \{\s*display: none;/, 'the More button is on screen at every width');
    // It holds a setting as well as formatting, so neither the button nor the menu says "formatting".
    assert.match(html, /id="moreButton"[^>]*aria-label="More options" title="More options"/);
    assert.match(html, /id="moreMenu"[^>]*aria-label="More options"/);
});

test('the Spellcheck item turns the editor\'s spellcheck off and on, and new editors keep the choice', () => {
    assert.match(app, /if \(item\.dataset\.command === 'spellcheck'\) toggleSpellcheck\(\);/);
    const toggle = app.match(/function toggleSpellcheck\(\) \{[\s\S]*?\n {4}}\n/)[0];
    assert.match(toggle, /spellcheck = !spellcheck;/);
    assert.match(toggle, /editing\.cm\.setSpellcheck\(editing\.view, spellcheck\)/);
    assert.match(toggle, /renderToolbar\(\)/);
    assert.match(app, /if \(command === 'spellcheck'\) return spellcheck;/);
    const options = app.match(/function editorOptions\(session\) \{[\s\S]*?\n {4}}\n/)[0];
    assert.match(options, /\bspellcheck,/);
});
