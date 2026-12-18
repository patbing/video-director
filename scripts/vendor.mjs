// Copies upstream skills unchanged from pinned commits and records their hashes.
// `node scripts/vendor.mjs` downloads; `node scripts/vendor.mjs --verify` re-downloads and compares bytes.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const UPSTREAM = [
    { repo: "kajisho5/ffmpeg-skill", sha: "2ef3c9fa1e3f95d5ce3ffc7175b12fea5a429954", license: "MIT", dirs: ["skills/ffmpeg-skill"], files: ["LICENSE"] },
    { repo: "pollinations/pollinations", sha: "0541da3a4d677c6280c7356b9fd32ba908933c89", license: "MIT", dirs: [], files: ["packages/polli-cli/SKILL.md", "LICENSE"] },
];
const verify = process.argv.includes("--verify");
const gh = (path) => fetch(`https://api.github.com/${path}`, { headers: { "User-Agent": "video-director-vendor", Accept: "application/vnd.github+json" } }).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
const raw = async (repo, sha, path) => { const r = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${path}`); if (!r.ok) throw new Error(`${repo}/${path}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function listFiles({ repo, sha, dirs, files }) {
    const tree = await gh(`repos/${repo}/git/trees/${sha}?recursive=1`);
    const inDirs = tree.tree.filter((n) => n.type === "blob" && dirs.some((d) => n.path.startsWith(`${d}/`))).map((n) => n.path);
    return [...inDirs, ...files];
}

const lock = verify ? JSON.parse(await readFile("UPSTREAM.lock.json", "utf8")) : { upstream: [] };
let mismatches = 0;
for (const up of UPSTREAM) {
    const name = up.repo.split("/")[1];
    const entry = verify ? lock.upstream.find((u) => u.repo === up.repo) : { repo: up.repo, sha: up.sha, license: up.license, files: {} };
    for (const path of verify ? Object.keys(entry.files) : await listFiles(up)) {
        const buf = await raw(up.repo, up.sha, path);
        const local = `skills/vendor/${name}/${path}`;
        if (verify) {
            const mine = sha256(await readFile(local));
            if (mine !== entry.files[path] || mine !== sha256(buf)) { mismatches++; console.log(`DIFFERS ${local}`); }
        } else {
            await mkdir(dirname(local), { recursive: true });
            await writeFile(local, buf);
            entry.files[path] = sha256(buf);
        }
    }
    if (!verify) lock.upstream.push(entry);
    console.log(`${verify ? "checked" : "vendored"} ${up.repo}@${up.sha.slice(0, 7)} (${Object.keys(entry.files).length} files)`);
}
if (verify) { console.log(mismatches ? `${mismatches} files differ` : "all vendored files are byte-identical to upstream"); process.exit(mismatches ? 1 : 0); }
await writeFile("UPSTREAM.lock.json", `${JSON.stringify(lock, null, 2)}\n`);
