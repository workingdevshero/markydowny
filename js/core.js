/**
 * Markydowny core helpers.
 *
 * Pure functions shared by the web app and the desktop (Tauri) app. Written as
 * a classic script so index.html keeps working when opened via file://, and
 * exported for Node so the logic can be unit tested.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.MarkyCore = api;
    }
})(typeof self !== 'undefined' ? self : this, function () {
    const MARKDOWN_EXTENSIONS = ['.md', '.markdown', '.mdown', '.mkd', '.mkdn'];

    function isMarkdownName(name) {
        const lower = String(name).toLowerCase();
        return MARKDOWN_EXTENSIONS.some(ext => lower.endsWith(ext));
    }

    /** Accepts markdown, plain text, or anything the OS didn't tag with a MIME type. */
    function isTextFile(file) {
        const type = file.type || '';
        return isMarkdownName(file.name) || type === '' || type.startsWith('text/');
    }

    /**
     * The root of a Windows path, as the desktop app gives them on Windows: 'C:\\' for a drive,
     * '\\\\server\\share\\' for a network share. null for any other path (POSIX, or relative).
     */
    function windowsRoot(path) {
        const m = /^(?:[A-Za-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+(?:[\\/]|$))/.exec(String(path));
        if (!m) return null;
        const root = m[0].replace(/\//g, '\\');
        return root.endsWith('\\') ? root : root + '\\';
    }

    /** Index of the last separator in `path`: `/`, or `\` too in a Windows path. */
    function lastSeparator(path) {
        const slash = path.lastIndexOf('/');
        return windowsRoot(path) ? Math.max(slash, path.lastIndexOf('\\')) : slash;
    }

    /** Directory portion of a path, including the trailing separator ('' if none). */
    function dirname(path) {
        return path.substring(0, lastSeparator(path) + 1);
    }

    /** Last segment of a path. */
    function basename(path) {
        return path.substring(lastSeparator(path) + 1);
    }

    /** Whether `path` is inside the folder `root`, both absolute paths from the desktop app. */
    function isInsideFolder(root, path) {
        const separator = windowsRoot(root) ? '\\' : '/';
        return String(path).startsWith(root.endsWith(separator) ? root : root + separator);
    }

    /** `parts` with `.` and empty segments dropped and `..` applied; null if `..` climbs out. */
    function normalizeSegments(parts) {
        const stack = [];
        for (const part of parts) {
            if (part === '' || part === '.') continue;
            if (part === '..') {
                if (stack.length === 0) return null;
                stack.pop();
                continue;
            }
            stack.push(part);
        }
        return stack;
    }

    /**
     * True for URLs with a scheme (https:, data:, blob:, mailto:, ...) or protocol-relative URLs.
     * A Windows drive path (D:\\a.png, or D:%5Ca.png as an inserted image writes it) is a file,
     * not a `d:` URL.
     */
    function isExternalUrl(url) {
        if (/^[a-z]:(?:[\\/]|%5c)/i.test(url)) return false;
        return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
    }

    /**
     * Classify a link href found in rendered markdown.
     *   'anchor'   -> in-page link (#section)
     *   'external' -> has a scheme, open outside the viewer
     *   'relative' -> points at another file next to the document
     */
    function classifyLink(href) {
        if (!href) return 'anchor';
        if (href.startsWith('#')) return 'anchor';
        if (isExternalUrl(href)) return 'external';
        return 'relative';
    }

    /**
     * Resolve `relPath` against `baseDir`, normalizing `.` and `..` segments.
     * Query strings / fragments are dropped and percent-escapes decoded, since
     * the result is used as a file path rather than a URL.
     *
     * A Windows `baseDir` (C:\\docs\\) gives a Windows path back: `/` and `\` both separate
     * segments, a target starting with either is from the root of the drive or share, and a
     * target that is itself a Windows path (D:\\a.png, \\\\server\\share\\a.png) is used as it is.
     *
     * Returns null if the path climbs above the root of `baseDir`.
     */
    function resolveRelativePath(baseDir, relPath) {
        let target = String(relPath).split(/[?#]/)[0];
        try {
            target = decodeURIComponent(target);
        } catch (_) {
            // Leave malformed escapes as-is.
        }

        const baseRoot = windowsRoot(baseDir);
        if (baseRoot) {
            const targetRoot = windowsRoot(target);
            if (targetRoot) {
                const stack = normalizeSegments(target.substring(targetRoot.length).split(/[\\/]/));
                return stack && targetRoot + stack.join('\\');
            }
            const isAbsolute = /^[\\/]/.test(target);
            const dir = isAbsolute ? [] : String(baseDir).substring(baseRoot.length).split(/[\\/]/);
            const stack = normalizeSegments(dir.concat(target.split(/[\\/]/)));
            return stack && baseRoot + stack.join('\\');
        }

        const isAbsolute = target.startsWith('/');
        const leadingSlash = isAbsolute || baseDir.startsWith('/');
        const stack = normalizeSegments((isAbsolute ? [] : baseDir.split('/')).concat(target.split('/')));
        return stack && (leadingSlash ? '/' : '') + stack.join('/');
    }

    /**
     * The path of `toPath` relative to the directory `fromDir` ('../' to climb out of it), as a
     * document links to a file: relativePath('/a/docs/', '/a/img/x.png') is '../img/x.png'.
     * Both are absolute, or both relative to the same place; null when one is and one isn't, or
     * when they're on different Windows drives or shares. The link always uses `/`.
     */
    function relativePath(fromDir, toPath) {
        let from = String(fromDir);
        let to = String(toPath);
        const fromRoot = windowsRoot(from);
        const toRoot = windowsRoot(to);
        if (fromRoot || toRoot) {
            if (!fromRoot || !toRoot || fromRoot.toLowerCase() !== toRoot.toLowerCase()) return null;
            from = from.substring(fromRoot.length);
            to = to.substring(toRoot.length);
        } else if (from.startsWith('/') !== to.startsWith('/')) {
            return null;
        }
        const separators = fromRoot ? /[\\/]/ : '/';
        const segments = (path) => path.split(separators).filter(part => part !== '' && part !== '.');
        const dir = segments(from);
        const target = segments(to);
        let common = 0;
        // The file's own name is never a directory in common.
        while (common < dir.length && common < target.length - 1 && dir[common] === target[common]) common++;
        return '../'.repeat(dir.length - common) + target.slice(common).join('/');
    }

    /** GitHub-style heading slug: "Hello, World!" -> "hello-world". */
    function slugify(text) {
        return String(text)
            .trim()
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s_-]/gu, '')
            .replace(/\s/g, '-');
    }

    /** Slug that isn't in `used` yet (adds -1, -2, ... like GitHub); records it in `used`. */
    function uniqueSlug(text, used) {
        const base = slugify(text) || 'section';
        let slug = base;
        for (let n = 1; used.has(slug); n++) {
            slug = `${base}-${n}`;
        }
        used.add(slug);
        return slug;
    }

    /** Most documents "Open all as tabs" opens at once; each tab is a window with its own webview. */
    const MAX_OPEN_ALL = 50;

    /**
     * Label for the file selector's "Open all as tabs" button, or null when it
     * shouldn't be offered (fewer than two files, or too many to open at once).
     */
    function openAllLabel(count) {
        if (!Number.isInteger(count) || count < 2 || count > MAX_OPEN_ALL) return null;
        return `Open all ${count} as tabs`;
    }

    /**
     * 'next' for ⌃Tab, 'previous' for ⌃⇧Tab, otherwise null. The desktop app
     * switches tabs with these; the webview sees them before the app's menu.
     */
    function tabStepForKey(event) {
        if (!event || event.key !== 'Tab' || !event.ctrlKey || event.metaKey || event.altKey) return null;
        return event.shiftKey ? 'previous' : 'next';
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ------------------------------------------------------------------
    // Live reload: keeping the reading position
    // ------------------------------------------------------------------

    /**
     * Where the reader is, relative to the rendered blocks rather than as a raw offset, so an
     * edit above the viewport (which changes the height of everything before it) doesn't move
     * the text being read.
     *
     * blocks: [{ top, height }] for the top-level blocks in page coordinates, in order.
     * y: the page offset of the top of the viewport.
     * Returns { index, offset }: the first block that reaches into the viewport, and how far
     * the viewport top is past that block's top (negative in the gap above it). null when there
     * are no blocks.
     */
    function captureScrollAnchor(blocks, y) {
        if (!blocks || blocks.length === 0) return null;
        for (let index = 0; index < blocks.length; index++) {
            const block = blocks[index];
            if (block.top + block.height > y) {
                return { index, offset: y - block.top };
            }
        }
        const index = blocks.length - 1;
        return { index, offset: y - blocks[index].top };
    }

    /**
     * The page offset that puts an anchor from captureScrollAnchor back at the top of the
     * viewport, given the new block positions. If the anchored block got shorter the offset is
     * clamped to it, and a missing block falls back to the last one. null if it can't apply.
     */
    function restoreScrollAnchor(anchor, blocks) {
        if (!anchor || !blocks || blocks.length === 0) return null;
        const index = Math.min(Math.max(anchor.index, 0), blocks.length - 1);
        const block = blocks[index];
        const offset = Math.min(anchor.offset, Math.max(block.height, 0));
        return Math.max(0, block.top + offset);
    }

    // ------------------------------------------------------------------
    // Live reload: what changed, and following it
    // ------------------------------------------------------------------

    /**
     * Compares the raw text of the old and new top-level blocks. Everything between the
     * unchanged start and the unchanged end is the change.
     *
     * Returns { changed, start, end, oldEnd, removedBefore }:
     *   new blocks [start, end) are new or changed; they replace old blocks [start, oldEnd).
     *   removedBefore: when blocks were only removed, the index in the new list they were
     *   removed before (=== newRaws.length when removed from the end); otherwise null.
     */
    function changedBlocks(oldRaws, newRaws) {
        const limit = Math.min(oldRaws.length, newRaws.length);
        let start = 0;
        while (start < limit && oldRaws[start] === newRaws[start]) start++;
        // The suffix may not overlap the prefix, or repeated blocks would be counted twice.
        let suffix = 0;
        while (
            suffix < limit - start &&
            oldRaws[oldRaws.length - 1 - suffix] === newRaws[newRaws.length - 1 - suffix]
        ) {
            suffix++;
        }
        const end = newRaws.length - suffix;
        const oldEnd = oldRaws.length - suffix;
        const changed = end > start || oldEnd > start;
        const removedBefore = changed && end === start ? start : null;
        return { changed, start, end, oldEnd, removedBefore };
    }

    /** Where old block `index` is after a change from changedBlocks. */
    function mapBlockIndex(index, diff) {
        if (!diff || !diff.changed || index < diff.start) return index;
        if (index >= diff.oldEnd) return index + (diff.end - diff.oldEnd);
        return Math.min(index, Math.max(diff.end - 1, diff.start));
    }

    /** The block a reload should draw attention to: the first changed one, or the removal point. */
    function changeTarget(diff, blockCount) {
        if (!diff || !diff.changed || blockCount === 0) return null;
        const index = diff.end > diff.start ? diff.start : diff.removedBefore;
        return Math.min(index, blockCount - 1);
    }

    /**
     * Follow mode as a state machine. state: { mode: 'off' | 'following' | 'paused', target }
     * where target is the block of the latest change (or null).
     *
     * Events:
     *   { type: 'reload', target, visible } - the document changed; visible: whether the
     *       target block is already in view.
     *   { type: 'userScroll' } - the reader scrolled. Following pauses, like a terminal.
     *   { type: 'toggle' } - the Follow button. Off or paused -> following, jumping to the
     *       latest change; following -> off.
     *   { type: 'reset' } - a different document: forget the target, un-pause.
     * Returns { state, scrollTo } where scrollTo is a block index to bring into view, or null.
     */
    function followReducer(state, event) {
        const next = { mode: state.mode, target: state.target };
        let scrollTo = null;
        switch (event.type) {
            case 'reload':
                next.target = event.target === undefined ? null : event.target;
                if (next.mode === 'following' && next.target !== null && !event.visible) {
                    scrollTo = next.target;
                }
                break;
            case 'userScroll':
                if (next.mode === 'following') next.mode = 'paused';
                break;
            case 'toggle':
                if (next.mode === 'following') {
                    next.mode = 'off';
                } else {
                    next.mode = 'following';
                    scrollTo = next.target;
                }
                break;
            case 'reset':
                next.target = null;
                if (next.mode === 'paused') next.mode = 'following';
                break;
        }
        return { state: next, scrollTo };
    }

    /** "Updated just now", "Updated 12s ago", "Updated 3 min ago", ... */
    function formatUpdated(elapsedMs) {
        const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
        if (seconds < 5) return 'Updated just now';
        if (seconds < 60) return `Updated ${seconds}s ago`;
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `Updated ${minutes} min ago`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `Updated ${hours} h ago`;
        return `Updated ${Math.floor(hours / 24)} d ago`;
    }

    // ------------------------------------------------------------------
    // Web live reload (File System Access API, Chromium browsers)
    // ------------------------------------------------------------------

    /**
     * What the browser offers for opening files as handles and watching them. Everything
     * false (Safari, Firefox) means the page keeps its one-time-copy behaviour.
     */
    function fileWatchSupport(win) {
        const w = win || {};
        const item = w.DataTransferItem && w.DataTransferItem.prototype;
        return {
            picker: typeof w.showOpenFilePicker === 'function',
            dropHandles: Boolean(item && typeof item.getAsFileSystemHandle === 'function'),
            observer: typeof w.FileSystemObserver === 'function',
        };
    }

    /**
     * Compares a re-read of a watched file with what was last seen.
     *   prev: { lastModified, size } or null; result: { ok: true, lastModified, size } or
     *   { ok: false }. Returns 'changed' | 'unchanged' | 'unavailable'.
     */
    function pollDecision(prev, result) {
        if (!result || !result.ok) return 'unavailable';
        if (!prev || prev.lastModified !== result.lastModified || prev.size !== result.size) return 'changed';
        return 'unchanged';
    }

    /**
     * Watches a file handle by polling getFile(). With observe: true (FileSystemObserver
     * wired by the caller, which calls check() on its records) it polls only while the file
     * is unavailable, to notice it coming back.
     *
     * options: { getFile, onChange(file), onUnavailable(error), interval = 1000, observe = false,
     *            setTimer = setTimeout, clearTimer = clearTimeout }
     * Methods: start(snapshot), stop(), setVisible(visible), check({ force }) -> Promise.
     * check({ force: true }) (an observer record) reports a change even if the size and
     * timestamp look the same; the caller compares the text.
     * Hidden pages don't poll (or act on observer records); becoming visible checks once.
     * Unavailability is reported once, not on every poll; a file that comes back is reported
     * as changed.
     */
    function createFilePoller(options) {
        const interval = options.interval || 1000;
        const setTimer = options.setTimer || setTimeout;
        const clearTimer = options.clearTimer || clearTimeout;
        let last = null;
        let available = true;
        let visible = true;
        let running = false;
        let timer = null;
        let checking = null;
        // An observer record arrived while hidden or mid-check: the next check is forced.
        let forceNext = false;

        function schedule() {
            cancel();
            if (!running || !visible) return;
            if (options.observe && available) return;
            timer = setTimer(() => {
                timer = null;
                check().then(schedule, schedule);
            }, interval);
        }

        function cancel() {
            if (timer !== null) {
                clearTimer(timer);
                timer = null;
            }
        }

        function check({ force = false } = {}) {
            if (!running) return Promise.resolve();
            if (force) forceNext = true;
            if (!visible) return Promise.resolve();
            // The check under way may have read the file before this record's change.
            if (checking) return force ? checking.then(() => check()) : checking;
            const forced = forceNext;
            forceNext = false;
            checking = Promise.resolve()
                .then(() => options.getFile())
                .then(
                    file => ({ ok: true, file, lastModified: file.lastModified, size: file.size }),
                    error => ({ ok: false, error })
                )
                .then(result => {
                    checking = null;
                    if (!running) return;
                    const wasAvailable = available;
                    const decision = pollDecision(last, result);
                    if (decision === 'unavailable') {
                        available = false;
                        if (wasAvailable) {
                            options.onUnavailable(result.error);
                            // An observer may not report the file coming back: poll for it.
                            schedule();
                        }
                        return;
                    }
                    available = true;
                    if (decision === 'changed' || !wasAvailable || forced) {
                        last = { lastModified: result.lastModified, size: result.size };
                        options.onChange(result.file);
                    }
                    if (!wasAvailable) schedule();
                });
            return checking;
        }

        return {
            start(snapshot) {
                last = snapshot ? { lastModified: snapshot.lastModified, size: snapshot.size } : null;
                running = true;
                available = true;
                schedule();
            },
            stop() {
                running = false;
                cancel();
            },
            setVisible(next) {
                if (next === visible) return;
                visible = next;
                if (!visible) {
                    cancel();
                    return;
                }
                check().then(schedule, schedule);
            },
            check,
            get polling() {
                return timer !== null;
            },
        };
    }

    // ------------------------------------------------------------------
    // Editing the markdown source
    // ------------------------------------------------------------------

    /**
     * 'toggle' for ⌘E (Ctrl+E elsewhere), 'save' for ⌘S (Ctrl+S), 'saveAs' for ⇧⌘S
     * (Ctrl+Shift+S), 'mode' for ⌘/ (Ctrl+/), otherwise null. On a Mac Ctrl+E is left alone: it moves to the end of the line in text
     * fields and the editor. '/' is a shifted key on some layouts, so Shift doesn't matter there.
     */
    function editorShortcut(event, isMac) {
        if (!event || event.altKey) return null;
        const modifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
        if (!modifier) return null;
        const key = String(event.key).toLowerCase();
        if (key === '/') return 'mode';
        if (event.shiftKey) return key === 's' ? 'saveAs' : null;
        if (key === 'e') return 'toggle';
        if (key === 's') return 'save';
        if (key === 'f') return 'find';
        return null;
    }

    // Han and kana: written without spaces, so each character counts as a word, as word
    // processors count them. (Korean puts spaces between its words.)
    const CJK_CHAR = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]|[\ud840-\ud87f][\udc00-\udfff]/g;
    const WORD_CHAR = /[\p{L}\p{N}]/u;
    // A link or image destination, with an optional title: (url "title"), (<url> 'title').
    const LINK_TARGET = String.raw`\(\s*(?:<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?\s*\)`;
    const IMAGE = new RegExp(String.raw`!\[([^\[\]]*)\](?:${LINK_TARGET}|\[[^\[\]]*\])?`, 'g');
    const LINK = new RegExp(String.raw`\[([^\[\]]*)\](?:${LINK_TARGET}|\[[^\[\]]*\])`, 'g');

    /** Words in a run of markdown prose (no code blocks), with the markup taken out. */
    function proseWords(text) {
        const spans = [];
        // Inline code is text as written: set it aside so nothing below rewrites it.
        let s = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, ticks, code) => {
            spans.push(code);
            return ` \u0000${spans.length - 1}\u0000 `;
        });
        s = s
            .replace(/<!--[\s\S]*?-->/g, ' ')
            // Reference definitions ([id]: url "title"; the url may be in <> or on the next
            // line, and the title on the next line). Before tags, so <url> isn't taken for one.
            .replace(/^ {0,3}\[[^\]\n]+\]:[ \t]*\n?[ \t]*(?:<[^<>\n]*>|\S+)(?:(?:[ \t]+|[ \t]*\n[ \t]*)(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?[ \t]*$/gm, ' ')
            // Autolinks show their URL, so it counts; other tags are markup.
            .replace(/<((?:[a-z][a-z0-9+.-]*:|mailto:)[^\s<>]+|[^\s<>@]+@[^\s<>@]+)>/gi, ' $1 ')
            .replace(/<\/?[a-z][^<>]*>/gi, ' ')
            // Footnote markers ([^1]).
            .replace(/\[\^[^\]\s]+\]:?/g, ' ');
        // Images inside links resolve first; a link's text and an image's alt text count.
        let previous;
        do {
            previous = s;
            s = s.replace(IMAGE, ' $1 ').replace(LINK, ' $1 ');
        } while (s !== previous);
        s = s
            // Blockquote markers, then list markers and task boxes, at the start of a line.
            .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
            .replace(/^[ \t]*(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)[ \t]*(?:\[[ xX]\](?=[ \t]|$))?/gm, ' ')
            // Table cell borders.
            .replace(/\|/g, ' ')
            .replace(/\u0000(\d+)\u0000/g, (m, i) => spans[Number(i)]);
        return countTokens(s);
    }

    /** Whitespace-separated runs with a letter or digit in them, plus one per CJK character. */
    function countTokens(text) {
        let count = 0;
        for (const token of text.split(/\s+/)) {
            const cjk = token.match(CJK_CHAR);
            if (!cjk) {
                if (WORD_CHAR.test(token)) count++;
                continue;
            }
            count += cjk.length;
            for (const part of token.split(CJK_CHAR)) {
                if (WORD_CHAR.test(part)) count++;
            }
        }
        return count;
    }

    /**
     * Words in `markdown` as a reader sees them: markup (#, **, list markers and task boxes,
     * a link's URL, code fences and their info strings, HTML tags) doesn't count, while a link's
     * text, an image's alt text and code do. CJK characters count one each.
     */
    function countWords(markdown) {
        const lines = String(markdown || '').split(/\r\n|\r|\n/);
        let count = 0;
        let prose = [];
        let fence = null;
        const flush = () => {
            if (prose.length) count += proseWords(prose.join('\n'));
            prose = [];
        };
        for (const line of lines) {
            if (fence) {
                // The closer sits behind the same blockquote markers and list indent as the opener.
                const close = line.match(/^(?:[ \t]*>)*[ \t]*(`{3,}|~{3,})[ \t]*$/);
                if (close && close[1][0] === fence[0] && close[1].length >= fence.length) {
                    fence = null;
                } else {
                    count += countTokens(line);
                }
                continue;
            }
            // A fence may sit in a list item or a blockquote.
            const open = line.match(/^(?:[ \t]*(?:>[ \t]?|[-*+][ \t]|\d{1,9}[.)][ \t]))*[ \t]*(`{3,}|~{3,})(.*)$/);
            if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
                flush();
                fence = open[1];
                continue;
            }
            prose.push(line);
        }
        flush();
        return count;
    }

    /** "1,204 words", or "37 of 1,204 words" when `selected` (a count of words) isn't null. */
    function formatWordCount(total, selected = null) {
        const n = (value) => Number(value).toLocaleString('en-US');
        const unit = total === 1 ? 'word' : 'words';
        return selected === null || selected === undefined
            ? `${n(total)} ${unit}`
            : `${n(selected)} of ${n(total)} ${unit}`;
    }

    const EDITOR_MODES = ['rich', 'markdown', 'split'];

    /**
     * The editor's view for the chosen `mode` ('rich', 'markdown' or 'split'): Split isn't
     * offered at phone widths (`splitOffered` false), where it shows as Markdown, its source.
     */
    function editorView(mode, splitOffered) {
        if (!EDITOR_MODES.includes(mode)) return 'rich';
        return mode === 'split' && !splitOffered ? 'markdown' : mode;
    }

    /** The view after `mode` in the switch (⌘/ goes round them): Rich, Markdown, then Split where it's offered. */
    function nextEditorMode(mode, splitOffered) {
        const modes = EDITOR_MODES.filter(m => splitOffered || m !== 'split');
        return modes[(modes.indexOf(editorView(mode, splitOffered)) + 1) % modes.length];
    }

    /**
     * The line break the editor should use for `text`: '\r\n' when every line ends that way,
     * otherwise '\n' (any other '\r' stays in the text as it is), so saving changes no bytes
     * the reader didn't edit.
     */
    function lineSeparator(text) {
        const s = String(text);
        return s.includes('\r\n') && !/(^|[^\r])\n/.test(s) ? '\r\n' : '\n';
    }

    function isHighSurrogate(code) {
        return code >= 0xd800 && code <= 0xdbff;
    }

    function isLowSurrogate(code) {
        return code >= 0xdc00 && code <= 0xdfff;
    }

    /**
     * The selection to keep when the editor's text is replaced from outside (live reload):
     * select all stays select all, in the same direction, whatever changed. CodeMirror's own
     * mapping never grows a selection over text added at its edges, so a session appending to
     * a file would otherwise end up outside it. `selection` is { anchor, head }; returns the
     * new { anchor, head }, or null when it wasn't the whole document (the editor maps it).
     */
    function selectAllAfterReplace(selection, oldLength, newLength) {
        const from = Math.min(selection.anchor, selection.head);
        const to = Math.max(selection.anchor, selection.head);
        if (oldLength === 0 || from !== 0 || to !== oldLength) return null;
        return selection.anchor <= selection.head ? { anchor: 0, head: newLength } : { anchor: newLength, head: 0 };
    }

    /**
     * The smallest single replacement that turns `oldText` into `newText`: everything between
     * their common prefix and common suffix. Returns { from, to, insert } (positions in
     * `oldText`), or null when they're equal. Never splits a surrogate pair.
     */
    function textChange(oldText, newText) {
        if (oldText === newText) return null;
        const limit = Math.min(oldText.length, newText.length);
        let start = 0;
        while (start < limit && oldText.charCodeAt(start) === newText.charCodeAt(start)) start++;
        if (start > 0 && isHighSurrogate(oldText.charCodeAt(start - 1))) start--;
        // The suffix may not overlap the prefix.
        let suffix = 0;
        while (
            suffix < limit - start &&
            oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)
        ) {
            suffix++;
        }
        if (suffix > 0 && isLowSurrogate(oldText.charCodeAt(oldText.length - suffix))) suffix--;
        return {
            from: start,
            to: oldText.length - suffix,
            insert: newText.slice(start, newText.length - suffix),
        };
    }

    /**
     * Where each block's raw text starts in `text`: the blocks come from the markdown lexer, in
     * order, so each is found after the one before. A block that can't be found starts where
     * the previous one ended. The lexer turns '\r\n' and '\r' into '\n', so the search runs on
     * text with the same line breaks, and the starts are offsets in `text` as it is.
     */
    function blockStarts(raws, text) {
        const lf = (value) => value.replace(/\r\n?/g, '\n');
        const flat = lf(text);
        // Offset in `text` of each offset in `flat` (only needed when they differ).
        let original = null;
        if (flat !== text) {
            original = new Uint32Array(flat.length + 1);
            let j = 0;
            for (let i = 0; i < text.length; i++) {
                original[j++] = i;
                if (text.charCodeAt(i) === 13 && text.charCodeAt(i + 1) === 10) i++;
            }
            original[j] = text.length;
        }
        const starts = [];
        let at = 0;
        for (const raw of raws) {
            const block = raw ? lf(raw) : '';
            const found = block ? flat.indexOf(block, at) : -1;
            const start = found === -1 ? at : found;
            starts.push(original ? original[start] : start);
            at = start + (found === -1 ? 0 : block.length);
        }
        return starts;
    }

    /** The block the text offset `offset` falls in (the last one starting at or before it). */
    function blockIndexAt(raws, text, offset) {
        const starts = blockStarts(raws, text);
        let index = 0;
        for (let i = 0; i < starts.length; i++) {
            if (starts[i] <= offset) index = i;
        }
        return starts.length === 0 ? null : index;
    }

    /** Where block `index` starts in `text` (0 when unknown). */
    function blockOffset(raws, text, index) {
        if (index === null || index === undefined) return 0;
        const starts = blockStarts(raws, text);
        if (starts.length === 0) return 0;
        return starts[Math.min(Math.max(index, 0), starts.length - 1)];
    }

    /**
     * Split view: where scroll position `y` in one pane is in the other, matching their blocks.
     * `from` and `to` are the tops of the same blocks in each pane (ascending, in the pane's
     * own coordinates), each ending with where its content ends. A position between two block
     * tops lands as far between the same two in the other pane; before the first, it's scaled
     * from the top of the pane; past the end, it carries on one for one.
     */
    function mapScrollPosition(from, to, y) {
        const count = Math.min(from.length, to.length);
        // The point at or before y: -1 is the top of the pane.
        let i = -1;
        while (i + 1 < count && from[i + 1] <= y) i++;
        const fromStart = i < 0 ? 0 : from[i];
        const toStart = i < 0 ? 0 : to[i];
        if (i + 1 >= count) return toStart + (y - fromStart);
        const span = from[i + 1] - fromStart;
        const fraction = span > 0 ? (y - fromStart) / span : 0;
        return toStart + fraction * (to[i + 1] - toStart);
    }

    /** A new document's title until it's saved, and the name its first save suggests. */
    const UNTITLED_TITLE = 'Untitled';
    const UNTITLED_FILE_NAME = 'Untitled.md';

    /**
     * How the editor saves `source` (the document on screen):
     *   'save' writes it in place: the desktop app, or a file handle the page can write.
     *   'saveAs' asks where first: an untitled document (source.kind 'untitled') in the desktop
     *     app or where the browser has showSaveFilePicker. After that it's a file like any other.
     *   'download' downloads a copy (an untitled one as Untitled.md).
     * env: { isDesktop, savePicker } (whether the browser has showSaveFilePicker).
     */
    function saveAction(source, env) {
        if (source && source.kind === 'untitled') return saveAsAction(env);
        if (env.isDesktop) return 'save';
        const handle = source && source.handle;
        return handle && typeof handle.createWritable === 'function' ? 'save' : 'download';
    }

    /**
     * How Save As saves: 'saveAs' asks where (the desktop app's Save panel, or the browser's
     * showSaveFilePicker), 'download' downloads a copy under the document's name (saveAsName).
     * env: as saveAction's.
     */
    function saveAsAction(env) {
        return env.isDesktop || env.savePicker ? 'saveAs' : 'download';
    }

    /** The name Save As suggests for `source`: its file's name, or Untitled.md while untitled. */
    function saveAsName(source) {
        if (!source || source.kind === 'untitled') return UNTITLED_FILE_NAME;
        if (source.path) return basename(source.path);
        if (source.handle && source.handle.name) return source.handle.name;
        return source.title || UNTITLED_FILE_NAME;
    }

    // ------------------------------------------------------------------
    // Export (js/export.js writes the files; PDF is printing)
    // ------------------------------------------------------------------

    /** What each export makes: its extension, and the Save dialog's file type. */
    const EXPORT_FORMATS = {
        html: { extension: 'html', description: 'Web Page', mime: 'text/html' },
        pdf: { extension: 'pdf', description: 'PDF', mime: 'application/pdf' },
        docx: {
            extension: 'docx',
            description: 'Word Document',
            mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        },
    };

    /** An export's title: the document's file name without its markdown extension ("README"). */
    function exportTitle(name) {
        const title = String(name || '').trim().replace(/\.(md|markdown|mdown|mkd|mkdn|txt)$/i, '').trim();
        return title || 'Untitled';
    }

    /** The name an export of the file `name` suggests: ("README.md", 'docx') -> "README.docx". */
    function exportName(name, format) {
        return `${exportTitle(name)}.${EXPORT_FORMATS[format].extension}`;
    }

    // ------------------------------------------------------------------
    // Unsaved work kept across quits and crashes
    // ------------------------------------------------------------------

    /** How long after a change its document's backup is written: at most this much typing is lost. */
    const BACKUP_DELAY_MS = 1000;

    /**
     * A short fingerprint of `text`, to tell whether a file changed since editing started: its
     * length in UTF-8 bytes and its 32-bit FNV-1a hash, as "<length>:<hash in hex>". The desktop
     * app computes the same (backups.rs).
     */
    function fingerprint(text) {
        const bytes = new TextEncoder().encode(text);
        let hash = 0x811c9dc5;
        for (let i = 0; i < bytes.length; i++) {
            hash = Math.imul(hash ^ bytes[i], 0x01000193);
        }
        return `${bytes.length}:${(hash >>> 0).toString(16).padStart(8, '0')}`;
    }

    /**
     * What a backup's file is like now. backup: { file, path?, fingerprint, missing? } (`file`,
     * or a desktop `path`, says it had one; `missing`, that it's an untitled document reopened
     * because its file had gone); current: the file's content now, or null when it's gone.
     * 'untitled' (it never had a file), 'missing', 'unchanged' or 'changed' (since editing
     * started).
     */
    function backupStatus(backup, current) {
        if (!backup.file && !backup.path) return backup.missing ? 'missing' : 'untitled';
        if (current === null || current === undefined) return 'missing';
        return fingerprint(current) === backup.fingerprint ? 'unchanged' : 'changed';
    }

    /**
     * How a backup reopens, given its status (backupStatus, or 'unreachable': the file can't be
     * opened from here, such as a browser that refused permission):
     *   { kind: 'untitled', title, text, missing } - an untitled document. One whose file is gone
     *     or can't be opened is titled after the file; `missing` asks for a note saying it was
     *     moved or deleted.
     *   { kind: 'file', text, changed } - the file, with the backup's text as unsaved edits;
     *     `changed` shows the "changed on disk" banner.
     */
    function restorePlan(backup, status) {
        const text = typeof backup.text === 'string' ? backup.text : '';
        if (status === 'unchanged' || status === 'changed') {
            return { kind: 'file', text, changed: status === 'changed' };
        }
        if (status === 'untitled') {
            return { kind: 'untitled', title: backup.title || UNTITLED_TITLE, text, missing: false };
        }
        const name = backup.name || (backup.path ? basename(backup.path) : '') || backup.title || UNTITLED_TITLE;
        return { kind: 'untitled', title: name, text, missing: status === 'missing' };
    }

    /** The drop zone's offer to reopen `count` backups (web). */
    function restoreLabel(count) {
        return count === 1 ? 'Restore 1 unsaved document' : `Restore ${count} unsaved documents`;
    }

    /** How many recent saves are remembered, so their echo from the file watch is recognised. */
    const MAX_WRITTEN = 4;

    /**
     * Unsaved changes and conflicts with the file on disk, as a reducer.
     * state: { base, dirty, conflict, restored, written }
     *   base: the file's content the editor's changes are against (what's on disk, as far as
     *     the page knows). Saving checks the file still has it.
     *   dirty: the editor's text differs from base.
     *   conflict: content that arrived on disk while there were unsaved changes, or null.
     *   restored: the conflict is a restored backup's (its work was done against an older
     *     version of the file), so it stays until it's answered, even if the file goes back to
     *     base.
     *   written: what this page saved recently, so a save coming back through the file watch
     *     isn't taken for someone else's change.
     *
     * Events (`text` is the editor's text when the event happens):
     *   { type: 'open', content } - editing starts from content.
     *   { type: 'edit', text } - the editor's text changed.
     *   { type: 'disk', content, text } - the file changed on disk.
     *   { type: 'saved', content, text } - content was written.
     *   { type: 'saveConflict', content, text } - a save was refused: the file holds content.
     *   { type: 'reload' } - the banner's Reload: take the file, drop the changes.
     *   { type: 'keepMine', text } - the banner's Keep mine: the next save overwrites the file.
     *   { type: 'revert' } - drop the changes.
     *   { type: 'restore', text, changed, unsaved } - unsaved work reopened after a relaunch: the
     *     editor holds text (the file's content, as of 'open', is what it's unsaved against).
     *     `changed`: the file changed on disk since the work was done, which the banner asks
     *     about until it's answered. `unsaved`: it counts as unsaved even when text is the same
     *     (an emptied file that's gone, reopened as an empty untitled document).
     * Returns { state, apply }: apply is text to put in the editor, or null.
     */
    function editReducer(state, event) {
        const next = state
            ? { base: state.base, dirty: state.dirty, conflict: state.conflict, restored: state.restored, written: state.written }
            : { base: '', dirty: false, conflict: null, restored: false, written: [] };
        let apply = null;
        switch (event.type) {
            case 'open':
                next.base = event.content;
                next.dirty = false;
                next.conflict = null;
                next.written = [];
                break;
            case 'edit':
                next.dirty = event.text !== next.base;
                break;
            case 'disk':
            case 'saveConflict':
                if (event.content === next.base && next.restored) {
                    // Back to what the file held at restore, which still isn't what the work
                    // was done against.
                    next.conflict = event.content;
                } else if (event.content === next.base) {
                    // Back to what the editor started from: nothing to choose between.
                    next.conflict = null;
                } else if (event.type === 'disk' && next.written.includes(event.content)) {
                    // One of this page's own saves, reported late.
                } else if (event.content === event.text) {
                    next.base = event.content;
                    next.dirty = false;
                    next.conflict = null;
                } else if (!next.dirty) {
                    next.base = event.content;
                    next.conflict = null;
                    apply = event.content;
                } else {
                    next.conflict = event.content;
                }
                break;
            case 'saved':
                next.base = event.content;
                next.dirty = event.text !== event.content;
                next.conflict = null;
                next.written = next.written.concat(event.content).slice(-MAX_WRITTEN);
                break;
            case 'reload':
                if (next.conflict === null) break;
                next.base = next.conflict;
                next.dirty = false;
                next.conflict = null;
                apply = next.base;
                break;
            case 'keepMine':
                if (next.conflict === null) break;
                next.base = next.conflict;
                next.conflict = null;
                next.dirty = event.text !== next.base;
                break;
            case 'restore':
                next.dirty = Boolean(event.unsaved) || event.text !== next.base;
                next.conflict = event.changed && next.dirty ? next.base : null;
                next.restored = next.conflict !== null;
                apply = event.text === next.base ? null : event.text;
                break;
            case 'revert':
                // With a change on disk too, revert to that: it's what the file holds now.
                if (next.conflict !== null) next.base = next.conflict;
                apply = next.dirty || next.conflict !== null ? next.base : null;
                next.dirty = false;
                next.conflict = null;
                break;
        }
        // Answered (Reload, Keep mine, Revert, a save) or gone: an ordinary state again.
        if (next.conflict === null) next.restored = false;
        return { state: next, apply };
    }

    return {
        UNTITLED_TITLE,
        UNTITLED_FILE_NAME,
        saveAction,
        saveAsAction,
        saveAsName,
        EXPORT_FORMATS,
        exportTitle,
        exportName,
        BACKUP_DELAY_MS,
        fingerprint,
        backupStatus,
        restorePlan,
        restoreLabel,
        editorShortcut,
        countWords,
        formatWordCount,
        EDITOR_MODES,
        editorView,
        nextEditorMode,
        lineSeparator,
        textChange,
        selectAllAfterReplace,
        blockStarts,
        blockIndexAt,
        blockOffset,
        mapScrollPosition,
        editReducer,
        fileWatchSupport,
        pollDecision,
        createFilePoller,
        changedBlocks,
        mapBlockIndex,
        changeTarget,
        followReducer,
        formatUpdated,
        captureScrollAnchor,
        restoreScrollAnchor,
        MARKDOWN_EXTENSIONS,
        isMarkdownName,
        isTextFile,
        windowsRoot,
        dirname,
        basename,
        isInsideFolder,
        isExternalUrl,
        classifyLink,
        resolveRelativePath,
        relativePath,
        slugify,
        uniqueSlug,
        MAX_OPEN_ALL,
        openAllLabel,
        tabStepForKey,
        escapeHtml,
    };
});
