import { createRequire } from "node:module";
import { readdir, readFile, writeFile } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { PNG } = require("playwright-core/lib/utilsBundle");
const directory = "docs/bujhi/qa/screens";
const files = await readdir(directory);
const report = [];
for (const file of files.filter(name => name.endsWith("-reference.png"))) {
  const key = file.replace("-reference.png", "");
  const actualFile = key + "-implementation.png";
  if (!files.includes(actualFile)) continue;
  const reference = PNG.sync.read(await readFile(directory + "/" + file));
  const actual = PNG.sync.read(await readFile(directory + "/" + actualFile));
  const width = Math.max(reference.width, actual.width);
  const height = Math.max(reference.height, actual.height);
  const difference = new PNG({ width, height });
  let changed = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const before = (y * reference.width + x) * 4;
      const after = (y * actual.width + x) * 4;
      const inside = x < reference.width && y < reference.height && x < actual.width && y < actual.height;
      const equal = inside && [0,1,2,3].every(channel => reference.data[before + channel] === actual.data[after + channel]);
      if (!equal) changed++;
      difference.data[offset] = equal ? actual.data[after] : 255;
      difference.data[offset + 1] = equal ? actual.data[after + 1] : 0;
      difference.data[offset + 2] = equal ? actual.data[after + 2] : 100;
      difference.data[offset + 3] = 255;
    }
  }
  await writeFile(directory + "/" + key + "-diff.png", PNG.sync.write(difference));
  report.push({state:key,reference:{width:reference.width,height:reference.height},implementation:{width:actual.width,height:actual.height},changedPixels:changed,totalPixels:width*height,exactMatch:changed===0});
}
await writeFile(directory + "/pixel-comparison.json", JSON.stringify(report,null,2));
console.log(JSON.stringify(report.map(item=>({state:item.state,changedPixels:item.changedPixels,exactMatch:item.exactMatch})),null,2));
if(report.some(item=>!item.exactMatch)) process.exitCode = 1;
