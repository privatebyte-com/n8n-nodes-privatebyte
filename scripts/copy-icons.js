const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const srcSvg = path.join(root, 'nodes', 'privatebyte.svg');
const distCreds = path.join(root, 'dist', 'credentials');
const distNodes = path.join(root, 'dist', 'nodes');
const srcNodes = path.join(root, 'nodes');

fs.copyFileSync(srcSvg, path.join(distCreds, 'privatebyte.svg'));
fs.copyFileSync(srcSvg, path.join(distNodes, 'privatebyte.svg'));
let codexCount = 0;

for (const entry of fs.readdirSync(distNodes, { withFileTypes: true })) {
	if (!entry.isDirectory()) continue;
	const dstDir = path.join(distNodes, entry.name);
	const srcDir = path.join(srcNodes, entry.name);
	fs.copyFileSync(srcSvg, path.join(dstDir, 'privatebyte.svg'));
	if (fs.existsSync(srcDir)) {
		for (const f of fs.readdirSync(srcDir)) {
			if (f.endsWith('.node.json')) {
				fs.copyFileSync(path.join(srcDir, f), path.join(dstDir, f));
				codexCount += 1;
			}
		}
	}
}
console.log(`Copied privatebyte.svg (credentials + nodes) and ${codexCount} codex .node.json files.`);
