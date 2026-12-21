const fs = require('node:fs');
const path = require('node:path');

const srcSvg = path.join(__dirname, '..', 'nodes', 'privatebyte.svg');
const distNodes = path.join(__dirname, '..', 'dist', 'nodes');

fs.copyFileSync(srcSvg, path.join(distNodes, 'privatebyte.svg'));
for (const entry of fs.readdirSync(distNodes, { withFileTypes: true })) {
	if (entry.isDirectory()) {
		fs.copyFileSync(srcSvg, path.join(distNodes, entry.name, 'privatebyte.svg'));
	}
}
console.log('Copied privatebyte.svg into all dist/nodes/* directories.');
