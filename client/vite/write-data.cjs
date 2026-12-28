/** Writes one small JSON file per page. Usage: node write-data.cjs <outDir> */
const fs = require('fs');
const path = require('path');
const { loadSite } = require('./site-data.cjs');

const OPEN_FILES = 64;

async function writeData(outDir) {
  const start = Date.now();
  const site = loadSite();
  const loaded = Date.now();
  const root = path.join(outDir, 'page-data');
  const paths = site.paths();

  const folders = new Set(paths.map(p => path.dirname(path.join(root, p))));
  folders.add(path.join(root, 'shared'));
  for (const folder of folders) fs.mkdirSync(folder, { recursive: true });

  for (const name of site.sharedNames()) {
    fs.writeFileSync(
      path.join(root, 'shared', `${name}.json`),
      JSON.stringify(site.shared(name))
    );
  }

  let next = 0;
  let bytes = 0;
  const writer = async () => {
    while (next < paths.length) {
      const pagePath = paths[next++];
      const json = JSON.stringify(site.page(pagePath));
      bytes += json.length;
      await fs.promises.writeFile(path.join(root, `${pagePath}.json`), json);
    }
  };
  await Promise.all(Array.from({ length: OPEN_FILES }, writer));

  const seconds = ms => (ms / 1000).toFixed(1);
  console.log(
    `✓ ${paths.length} pages of data (${Math.round(bytes / 1e6)} MB) in ${seconds(Date.now() - start)}s (${seconds(loaded - start)}s reading the curriculum)`
  );
}

if (require.main === module) {
  writeData(path.resolve(process.argv[2])).catch(error => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { writeData };
