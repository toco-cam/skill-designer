# Release process

A release is one self-contained HTML file: `skill-designer.html`. It holds the page, the styles and the script. It opens from the file system with a double-click and needs no server and no network.

## How the build works

`npm run build` runs `scripts/build.js`. The script does these steps:

1. It bundles `src/view.js` and its imports into one script with esbuild.
2. It puts the script and `src/styles.css` into a copy of `index.html`.
3. It adds the version from `package.json` as `<meta name="version">`.
4. It writes the result to `dist/skill-designer.html`. Git ignores the `dist/` folder.

The browser test `e2e/standalone.spec.js` builds the file, opens it from `file://`, and checks that the page works and loads no other files.

## Make a release

Do these steps on `main`, with a clean working tree:

1. Run the tests:

   ```bash
   npm test
   npm run test:browser
   ```

2. Set the new version in `package.json` and `package-lock.json`, make a commit, and make a tag. Use `patch`, `minor` or `major`:

   ```bash
   npm version minor
   ```

3. Push the commit and the tag:

   ```bash
   git push --follow-tags
   ```

4. The GitHub workflow `.github/workflows/release.yml` starts on the tag. It does these steps:
   1. It checks that the tag is the same as the version in `package.json`.
   2. It runs the unit tests and the browser tests.
   3. It builds `dist/skill-designer.html`.
   4. It makes a GitHub release for the tag, with the file attached and notes generated from the commits.

5. Check the release on the [releases page](https://github.com/toco-cam/skill-designer/releases). Download `skill-designer.html`, open it, and do a short check.

## GitHub Pages

The workflow `.github/workflows/pages.yml` publishes the same file as a web page. It runs on each push to `main`, and you can also start it by hand on the Actions page. It does these steps:

1. It runs the unit tests.
2. It builds `dist/skill-designer.html`.
3. It publishes the file as `index.html` on GitHub Pages.

## Build without a release

To get the file on your computer only, run:

```bash
npm run build
```

Then open `dist/skill-designer.html`.

## Clipboard in the release file

**Copy for Obsidian** first uses the clipboard API. A browser can block that API on a `file://` page. The page then copies with a hidden text area and the browser copy command. The release test checks this second method. If both methods fail, the button shows "Copy failed".
