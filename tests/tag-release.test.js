const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'tag-release.yml'), 'utf8');

/** The text of a job: the lines indented under it. */
function job(name) {
    const [, tag, release, ...more] = workflow.split(/^jobs:\n/m)[1].split(/^ {2}(?:tag|release):\n/m);
    assert.deepEqual(workflow.split(/^jobs:\n/m)[1].match(/^ {2}[\w-]+:\s*$/gm), ['  tag:', '  release:']);
    assert.deepEqual(more, []);
    return { tag, release }[name];
}

const tagJob = () => job('tag');

/** The run script of the step named `name`, unindented. */
function stepScript(name) {
    const text = tagJob().split(`- name: ${name}\n`)[1];
    assert.ok(text, `no step named ${name}`);
    return text.split(/^ {6}- /m)[0].match(/run: \|\n((?: {10}.*\n|\n)+)/)[1].replace(/^ {10}/gm, '');
}

test('the workflow runs on pushes to main that change a version file, and by hand', () => {
    const on = workflow.split(/^on:\n/m)[1].split(/^\S/m)[0];
    assert.match(on, /^ {2}push:\n {4}branches: \[main\]\n {4}paths:\n/m);
    const paths = [...on.split(/^ {4}paths:\n/m)[1].matchAll(/^ {6}- (.*)$/gm)].map(m => m[1]);
    assert.deepEqual(paths.sort(), ['package.json', 'src-tauri/Cargo.toml', 'src-tauri/tauri.conf.json']);
    // The same three files check-release-version.mjs reads.
    assert.match(fs.readFileSync(path.join(root, 'scripts', 'check-release-version.mjs'), 'utf8'),
        /VERSION_FILES = \['package\.json', 'src-tauri\/Cargo\.toml', 'src-tauri\/tauri\.conf\.json'\]/);
    assert.doesNotMatch(on, /tags:|pull_request/);
    assert.match(on, /^ {2}workflow_dispatch:/m);
    // A dispatch on another branch never tags.
    assert.match(tagJob(), /^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
});

test('both jobs ask only for contents: write', () => {
    assert.match(workflow, /^permissions: \{\}$/m);
    for (const text of [job('tag'), job('release')]) {
        const permissions = text.split(/^ {4}permissions:\n/m)[1].match(/^(?: {6}.*\n)+/)[0];
        assert.equal(permissions, '      contents: write\n');
        assert.equal(text.match(/permissions:/g).length, 1);
    }
});

test('the release runs as part of this run on main, and only when there is a tag to release', () => {
    assert.match(tagJob(), /^ {6}tag: \$\{\{ steps\.tag\.outputs\.tag \}\}$/m);
    const release = job('release');
    assert.match(release, /^ {4}needs: tag$/m);
    assert.match(release, /^ {4}if: needs\.tag\.outputs\.tag$/m);
    assert.match(release, /^ {4}uses: \.\/\.github\/workflows\/release\.yml$/m);
    assert.match(release, /^ {6}tag: \$\{\{ needs\.tag\.outputs\.tag \}\}$/m);
    assert.match(release, /^ {4}secrets: inherit$/m);
    // Starting it on the tag would run it from the tag, which the signing environment doesn't let in.
    assert.doesNotMatch(workflow, /gh workflow run/);
});

test('the version comes from check-release-version.mjs, which fails when the files disagree', () => {
    const text = tagJob();
    assert.match(text, /- id: version\n {8}run: node scripts\/check-release-version\.mjs\n/);
    assert.match(text, /VERSION: \$\{\{ steps\.version\.outputs\.version \}\}/);
    assert.ok(text.indexOf('check-release-version') < text.indexOf('- name: Tag the commit'));
});

test('runs are grouped per commit, so a waiting bump is never cancelled by the next one', () => {
    // GitHub keeps one pending run per group, whatever cancel-in-progress says.
    assert.match(workflow, /^concurrency:\n {2}group: tag-release-\$\{\{ github\.sha \}\}\n {2}cancel-in-progress: false\n/m);
});

/**
 * Runs the tag step with a fake `gh` on the PATH. `existing` is what the fake reports already
 * exists: a `tag` (with the commit `tagSha` it points at, abc123 by default), a `release` (by tag
 * name) or neither. `createFails` makes creating the tag fail. Returns the gh calls, the tag to
 * release and the summary.
 */
function runTagStep({ version = '1.2.0', existing = {}, createFails = false } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'markydowny-tag-release-'));
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    // Prints what the step's --jq filters would pick out of the API's answer.
    fs.writeFileSync(path.join(bin, 'gh'), `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$GH_LOG"
case "$*" in
  "api repos/$GITHUB_REPOSITORY/git/matching-refs/tags/"*) [[ -n "$FAKE_TAG" ]] && echo "$FAKE_TAG_SHA" ;;
  "api repos/$GITHUB_REPOSITORY/releases "*) [[ -n "$FAKE_RELEASE" ]] && echo "$FAKE_RELEASE" ;;
  "api repos/$GITHUB_REPOSITORY/git/refs "*) [[ -n "$FAKE_CREATE_FAILS" ]] && exit 1 ;;
esac
exit 0
`, { mode: 0o755 });
    const log = path.join(dir, 'gh.log');
    const summary = path.join(dir, 'summary.md');
    const output = path.join(dir, 'output');
    const r = spawnSync('bash', ['-e', '-c', stepScript('Tag the commit')], {
        encoding: 'utf8',
        env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            GH_LOG: log,
            GITHUB_STEP_SUMMARY: summary,
            GITHUB_OUTPUT: output,
            GITHUB_REPOSITORY: 'workingdevshero/markydowny',
            GITHUB_SHA: 'abc123',
            VERSION: version,
            FAKE_TAG: existing.tag ?? '',
            FAKE_TAG_SHA: existing.tagSha ?? 'abc123',
            FAKE_CREATE_FAILS: createFails ? '1' : '',
            FAKE_RELEASE: existing.release ?? '',
        },
    });
    const read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
    return { status: r.status, stderr: r.stderr, calls: read(log).trim().split('\n'), output: read(output), summary: read(summary) };
}

test('a new version is tagged on the pushed commit, and handed to the release', () => {
    const r = runTagStep({ version: '1.2.0' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.calls.includes('api repos/workingdevshero/markydowny/git/refs -f ref=refs/tags/v1.2.0 -f sha=abc123'), r.calls.join('\n'));
    assert.equal(r.output, 'tag=v1.2.0\n');
    assert.match(r.summary, /Tagged abc123 as v1\.2\.0/);
});

test('a prerelease version is tagged as one', () => {
    const r = runTagStep({ version: '1.2.0-beta.1' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.output, 'tag=v1.2.0-beta.1\n');
});

for (const [what, existing, summary] of [
    ['a tag on another commit', { tag: 'v1.2.0', tagSha: 'def456' }, /v1\.2\.0 already tags def456, not abc123/],
    ['a release', { release: 'v1.2.0' }, /v1\.2\.0 already has a release/],
    ['a release and a tag on this commit', { tag: 'v1.2.0', release: 'v1.2.0' }, /v1\.2\.0 already has a release/],
]) {
    test(`nothing is tagged or released when v<version> exists as ${what}`, () => {
        const r = runTagStep({ version: '1.2.0', existing });
        assert.equal(r.status, 0, r.stderr);
        assert.ok(!r.calls.some(c => c.includes('git/refs ')), r.calls.join('\n'));
        assert.equal(r.output, '');
        assert.match(r.summary, summary);
    });
}

test('nothing is released when the tag can\'t be made, and a tag left on this commit is released', () => {
    const failed = runTagStep({ version: '1.2.0', createFails: true });
    assert.notEqual(failed.status, 0);
    assert.equal(failed.output, '');
    assert.doesNotMatch(failed.summary, /Tagged/);
    // A tag on this commit with no release is from a run that failed before it made one.
    const rerun = runTagStep({ version: '1.2.0', existing: { tag: 'v1.2.0', tagSha: 'abc123' } });
    assert.equal(rerun.status, 0, rerun.stderr);
    assert.ok(!rerun.calls.some(c => c.includes('git/refs ')), 'the tag is not created twice');
    assert.equal(rerun.output, 'tag=v1.2.0\n');
});

test('the existence checks match the tag exactly, not a longer tag it prefixes', () => {
    const script = stepScript('Tag the commit');
    // matching-refs/tags/v1.2.0 also lists v1.2.0-beta.1, so the ref is compared in full.
    assert.match(script, /select\(\.ref == \\"refs\/tags\/\$tag\\"\) \| \.object\.sha/);
    assert.match(script, /select\(\.tag_name == \\"\$tag\\"\)/);
    // Drafts are listed too, and a failing API call fails the step rather than reading as "none".
    assert.match(script, /releases" --paginate/);
    assert.doesNotMatch(script, /\|\| true|2>\s*\/dev\/null/);
});
