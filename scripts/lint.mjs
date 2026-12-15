#!/usr/bin/env node
/**
 * Static compliance & quality verifier for n8n Verified Community Nodes (n8n Cloud)
 * and n8n.io/workflows template JSON exports.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

function check(condition, message) {
	if (!condition) errors.push(message);
}

// 1. Validate package.json against n8n Verified Community Node rules
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
check(pkg.name.startsWith('n8n-nodes-'), `package.json name must start with "n8n-nodes-" (got "${pkg.name}")`);
check(
	Array.isArray(pkg.keywords) && pkg.keywords.includes('n8n-community-node-package'),
	'package.json keywords must include "n8n-community-node-package"',
);
check(
	!pkg.dependencies || Object.keys(pkg.dependencies).length === 0,
	'n8n Cloud Verified nodes must have zero runtime dependencies',
);
check(
	Boolean(pkg.peerDependencies && pkg.peerDependencies['n8n-workflow']),
	'package.json peerDependencies should declare "n8n-workflow"',
);
check(pkg.n8n?.n8nNodesApiVersion === 1, 'package.json n8n.n8nNodesApiVersion must be 1');
check(pkg.publishConfig?.provenance === true, 'package.json publishConfig.provenance must be true');
check(
	Boolean(pkg.repository?.url && pkg.repository.url.includes('github.com/')),
	'package.json must declare a public GitHub repository URL for npm provenance',
);

for (const rel of [...(pkg.n8n?.credentials ?? []), ...(pkg.n8n?.nodes ?? [])]) {
	check(fs.existsSync(path.join(ROOT, rel)), `Missing compiled n8n entry: ${rel} (run npm run build)`);
}
check(
	fs.existsSync(path.join(ROOT, 'dist/nodes/Fablun/fablun.svg')),
	'Missing dist/nodes/Fablun/fablun.svg icon asset',
);
check(
	fs.existsSync(path.join(ROOT, 'dist/nodes/Fablun/Fablun.node.json')),
	'Missing dist/nodes/Fablun/Fablun.node.json codex metadata',
);

// 2. Validate codex JSON
const codex = JSON.parse(fs.readFileSync(path.join(ROOT, 'nodes/Fablun/Fablun.node.json'), 'utf8'));
check(codex.node === 'n8n-nodes-fablun.fablun', 'Codex node identifier must match "n8n-nodes-fablun.fablun"');
check(Array.isArray(codex.categories) && codex.categories.length > 0, 'Codex must list categories');
check(Array.isArray(codex.alias) && codex.alias.length >= 5, 'Codex should include discovery aliases');

// 3. Validate n8n Cloud sandbox rules across nodes/ and credentials/
const tsFiles = [
	'nodes/Fablun/Fablun.node.ts',
	'nodes/Fablun/fablunClient.ts',
	'credentials/FablunApi.credentials.ts',
];

const forbiddenPatterns = [
	{ re: /\bfrom\s+['"]node:/g, msg: 'Node core module import ("node:*") is forbidden for n8n Cloud' },
	{ re: /\brequire\s*\(\s*['"](?:node:)?(?:fs|path|crypto|child_process|http|https|os|net|tls)['"]\s*\)/g, msg: 'Node core require() is forbidden for n8n Cloud' },
	{ re: /\bsetTimeout\s*\(/g, msg: 'Direct setTimeout() is restricted; use n8n-workflow sleep()' },
	{ re: /\bsetInterval\s*\(/g, msg: 'Direct setInterval() is restricted' },
	{ re: /\bfetch\s*\(/g, msg: 'Direct global fetch() is restricted; use this.helpers.httpRequest()' },
	{ re: /\bconsole\.(?:log|debug|info|warn|error)\s*\(/g, msg: 'console.* calls are not allowed in community nodes' },
	{ re: /\$1(?:\.00)?\s*free/i, msg: 'Remove "$1 free" bait copy from node/credential text' },
	{ re: /fablun\.com\/dashboard/i, msg: 'Use https://fablun.com/console instead of legacy /dashboard' },
];

for (const rel of tsFiles) {
	const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
	for (const rule of forbiddenPatterns) {
		rule.re.lastIndex = 0;
		check(!rule.re.test(src), `${rel}: ${rule.msg}`);
	}
}

const nodeSrc = fs.readFileSync(path.join(ROOT, 'nodes/Fablun/Fablun.node.ts'), 'utf8');
check(nodeSrc.includes('usableAsTool: true'), 'Fablun.node.ts should declare usableAsTool: true');
check(nodeSrc.includes('helpers.httpRequest'), 'Fablun.node.ts must use this.helpers.httpRequest');
check(nodeSrc.includes('NodeApiError'), 'Fablun.node.ts should wrap API errors with NodeApiError');

const credSrc = fs.readFileSync(path.join(ROOT, 'credentials/FablunApi.credentials.ts'), 'utf8');
check(credSrc.includes('test: ICredentialTestRequest'), 'FablunApi.credentials.ts must define a credential test request');

// 4. Validate GitHub Actions provenance workflow
const publishYml = fs.readFileSync(path.join(ROOT, '.github/workflows/publish.yml'), 'utf8');
check(publishYml.includes('id-token: write'), 'publish.yml must grant id-token: write for npm OIDC provenance');
check(publishYml.includes('--provenance'), 'publish.yml must run npm publish --provenance');
check(
	!/^\s*registry-url\s*:/m.test(publishYml),
	'publish.yml must omit setup-node registry-url when using pure OIDC Trusted Publishing without NODE_AUTH_TOKEN',
);
check(fs.existsSync(path.join(ROOT, '.github/workflows/ci.yml')), 'Missing .github/workflows/ci.yml');

// 5. Validate README & Submission Kit free of $1 free bait and malformed /console#...? URLs
for (const docRel of ['README.md', 'templates/N8N_SUBMISSION_KIT.md']) {
	const doc = fs.readFileSync(path.join(ROOT, docRel), 'utf8');
	check(!/\$1(?:\.00)?\s*free/i.test(doc), `${docRel}: must not contain "$1 free" bait copy`);
	check(!/fablun\.com\/dashboard/i.test(doc), `${docRel}: must not reference legacy /dashboard URL`);
	check(!/\/console#[^\s"')\]\[(`]*\?/i.test(doc), `${docRel}: query params (?ref=...) must precede #fragment in /console URLs`);
}

// 6. Validate all template & example workflow JSONs
const templateFiles = [
	'templates/01-ecommerce-sku-batch-swap.json',
	'templates/02-ugc-character-swap-factory.json',
	'templates/03-multi-shot-ai-video-pipeline.json',
	'examples/ecommerce-swap-batch.json',
	'examples/ai-video-pipeline.json',
];

function rectsOverlap(a, b) {
	return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

for (const rel of templateFiles) {
	const full = path.join(ROOT, rel);
	check(fs.existsSync(full), `Missing workflow template: ${rel}`);
	if (!fs.existsSync(full)) continue;
	const raw = fs.readFileSync(full, 'utf8');
	check(!/sk-fablun-[A-Za-z0-9]{8,}/.test(raw), `${rel}: potential hardcoded Fablun API key detected`);
	check(!/\$1(?:\.00)?\s*free/i.test(raw), `${rel}: must not contain "$1 free" bait copy`);
	check(!/\/console#[^\s"')\]\[(`]*\?/i.test(raw), `${rel}: query params (?ref=...) must precede #fragment in /console URLs`);

	const wf = JSON.parse(raw);
	check(typeof wf.name === 'string' && wf.name.length > 5, `${rel}: workflow must have a descriptive name`);
	check(Array.isArray(wf.nodes) && wf.nodes.length >= 2, `${rel}: workflow must contain nodes`);
	check(wf.connections && typeof wf.connections === 'object', `${rel}: workflow must define connections`);

	const names = new Set();
	const ids = new Set();
	let fablunNodeCount = 0;
	let stickyCount = 0;
	const nonStickyBoxes = [];
	const stickyBoxes = [];

	for (const node of wf.nodes) {
		check(typeof node.id === 'string' && !ids.has(node.id), `${rel}: duplicate or invalid node id "${node.id}"`);
		check(typeof node.name === 'string' && !names.has(node.name), `${rel}: duplicate or invalid node name "${node.name}"`);
		ids.add(node.id);
		names.add(node.name);
		check(
			Array.isArray(node.position) && node.position.length === 2 && node.position.every(Number.isFinite),
			`${rel}: node "${node.name}" must have numeric [x, y] position`,
		);
		if (node.type === 'n8n-nodes-fablun.fablun') fablunNodeCount += 1;
		if (node.type === 'n8n-nodes-base.stickyNote') {
			stickyCount += 1;
			const w = Number(node.parameters?.width || 300);
			const h = Number(node.parameters?.height || 160);
			stickyBoxes.push({
				name: node.name,
				x1: node.position[0],
				y1: node.position[1],
				x2: node.position[0] + w,
				y2: node.position[1] + h,
			});
		} else {
			nonStickyBoxes.push({
				name: node.name,
				x1: node.position[0],
				y1: node.position[1],
				x2: node.position[0] + 180,
				y2: node.position[1] + 100,
			});
		}
	}

	check(fablunNodeCount >= 1, `${rel}: must include at least one Fablun node`);
	check(stickyCount >= 1, `${rel}: must include Sticky Notes for onboarding`);

	if (rel.startsWith('templates/')) {
		check(stickyCount >= 2, `${rel}: official templates must include multiple Sticky Notes`);
		check(raw.includes('?ref='), `${rel}: official templates must include ?ref= attribution placeholder`);
	}

	// Verify all connection endpoints reference real node names
	for (const [srcName, connObj] of Object.entries(wf.connections)) {
		check(names.has(srcName), `${rel}: connection source "${srcName}" does not match any node name`);
		for (const outputs of Object.values(connObj)) {
			for (const branch of outputs) {
				for (const edge of branch) {
					check(names.has(edge.node), `${rel}: connection target "${edge.node}" does not match any node name`);
				}
			}
		}
	}

	// Ensure regular nodes do not collide with each other or sticky notes
	for (let i = 0; i < nonStickyBoxes.length; i += 1) {
		for (let j = i + 1; j < nonStickyBoxes.length; j += 1) {
			check(
				!rectsOverlap(nonStickyBoxes[i], nonStickyBoxes[j]),
				`${rel}: nodes "${nonStickyBoxes[i].name}" and "${nonStickyBoxes[j].name}" overlap on canvas`,
			);
		}
		for (const s of stickyBoxes) {
			check(
				!rectsOverlap(nonStickyBoxes[i], s),
				`${rel}: node "${nonStickyBoxes[i].name}" overlaps sticky note "${s.name}"`,
			);
		}
	}
	for (let i = 0; i < stickyBoxes.length; i += 1) {
		for (let j = i + 1; j < stickyBoxes.length; j += 1) {
			check(
				!rectsOverlap(stickyBoxes[i], stickyBoxes[j]),
				`${rel}: sticky notes "${stickyBoxes[i].name}" and "${stickyBoxes[j].name}" overlap`,
			);
		}
	}
}

if (errors.length > 0) {
	console.error(`n8n Verified lint failed with ${errors.length} issue(s):`);
	for (const err of errors) console.error(`  - ${err}`);
	process.exit(1);
}

console.log(
	`OK: n8n-nodes-fablun v${pkg.version} passed all n8n Cloud/Verified checks (${tsFiles.length} source files, ${templateFiles.length} workflows).`,
);
