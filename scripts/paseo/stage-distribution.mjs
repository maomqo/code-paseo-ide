import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { digest, inputDigest, validateLock } from "../../packages/explorer-ui/scripts/plugin-distribution.mjs";
import { fingerprintBuildMetadata } from "../../packages/explorer-ui/scripts/plugin-build-inputs.mjs";

const legacyRecipe = "9fd94f2b13e355bb05022114f4ab964cc4d50e609d069dab9416280635af5f19";
const currentRecipe = "80293675a46c614a1fe983c85df74740e31a526b80b9e9c987d555af8ba78c29";

function under(root, path) {
  const full = resolve(root, path);
  if (!full.startsWith(root + sep)) throw Error("Plugin file is outside its assigned directory.");
  return full;
}

export async function stageDistribution(ui, { paseo }) {
  const repo = resolve(ui, "../..");
  const lockBytes = await readFile(resolve(repo, "resources/plugin-distribution.lock.json"));
  const lock = validateLock(JSON.parse(lockBytes));
  const entries = lock.packages.filter(({ descriptor }) => !paseo || descriptor.id !== "lan-remote");
  const stage = resolve(ui, "dist", `.paseo-plugins-${randomUUID()}`);
  const out = resolve(ui, "dist", "plugins");
  const previous = stage + "-previous";
  const catalog = entries.map(item => item.descriptor);
  await mkdir(stage, { recursive: true });
  try {
    for (const item of entries) {
      const { descriptor } = item;
      if (item.buildMetadata && JSON.stringify(await fingerprintBuildMetadata(ui, descriptor.id)) !== JSON.stringify(item.buildMetadata)) {
        throw Error(`Plugin build metadata changed: ${descriptor.id}`);
      }
      for (const [name, original] of Object.entries(item.inputs)) {
        // The reviewed consumer recipe adds a Paseo build target. Producer
        // sources and release asset hashes still use the distribution lock.
        const expected = name === "scripts/build.mjs" && original === legacyRecipe ? currentRecipe : original;
        const filename = resolve(ui, name);
        if (!filename.startsWith(repo + sep) ||
            inputDigest(await readFile(filename), name, item.inputFormat) !== expected) {
          throw Error(`Plugin source input changed: ${descriptor.id}/${name}`);
        }
      }
      const destination = under(stage, `${descriptor.category}/${descriptor.id}`);
      const source = under(repo, item.artifactRoot);
      await mkdir(destination, { recursive: true });
      for (const asset of [descriptor, ...descriptor.resources ?? []]) {
        const filename = asset.relativePath ?? asset.asset;
        const bytes = await readFile(under(source, filename));
        if (bytes.length !== asset.size || digest(bytes) !== asset.sha256) {
          throw Error(`Locked plugin asset failed size/SHA verification: ${descriptor.id}/${filename}`);
        }
        const target = under(destination, filename);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, bytes);
      }
      for (const name of ["README.md", "THIRD_PARTY_NOTICES_EN.md", `${descriptor.id}.metafile.json`]) {
        try { await writeFile(under(destination, name), await readFile(under(source, name))); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
      }
      await writeFile(under(destination, "manifest.json"), JSON.stringify(descriptor, null, 2) + "\n");
    }
    await writeFile(under(stage, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
    let backedUp = false;
    try { await rename(out, previous); backedUp = true; }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    try { await rename(stage, out); }
    catch (error) {
      if (backedUp) await rename(previous, out);
      throw error;
    }
    if (backedUp) await rm(previous, { recursive: true, force: true });
    await writeFile(resolve(ui, "dist/plugin-input-provenance.json"), JSON.stringify({
      schema: 1,
      lockSha256: digest(lockBytes),
      packages: entries.map(({ descriptor, inputs }) => ({
        id: descriptor.id, version: descriptor.version, releaseTag: descriptor.releaseTag, sha256: descriptor.sha256,
        reused: true, inputs: Object.keys(inputs).length,
      })),
    }, null, 2) + "\n");
    return catalog;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
