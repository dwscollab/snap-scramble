// Builds the phone-playable demo: a static single-page app with hash routing and
// every service mocked. Hash routing can't include server files, so this copies
// the project to a temp folder without src/routes/api, src/routes/auth and the server hook.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve('.');
const tmp = join(root, '.demo-build');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp);
for (const f of ['src', 'static', 'package.json', 'svelte.config.js', 'vite.config.ts', 'tsconfig.json']) cpSync(join(root, f), join(tmp, f), { recursive: true });
rmSync(join(tmp, 'src/routes/api'), { recursive: true, force: true });
rmSync(join(tmp, 'src/routes/auth'), { recursive: true, force: true }); // email-link sign-in, server only
rmSync(join(tmp, 'src/hooks.server.ts'), { force: true });
rmSync(join(tmp, 'src/lib/server'), { recursive: true, force: true });
rmSync(join(tmp, 'src/routes/+layout.ts'), { force: true }); // page options don't apply with hash routing
symlinkSync(join(root, 'node_modules'), join(tmp, 'node_modules'), 'dir');
execSync('npx vite build', { cwd: tmp, stdio: 'inherit', env: { ...process.env, DEMO_STATIC: '1' } });
rmSync(join(root, 'build-demo'), { recursive: true, force: true });
cpSync(join(tmp, 'build-demo'), join(root, 'build-demo'), { recursive: true });
rmSync(tmp, { recursive: true, force: true });
// The SPA fallback page uses root-absolute paths; make them relative so the demo
// works from any folder (for example a static host's sub-path).
const page = join(root, 'build-demo/index.html');
writeFileSync(page, readFileSync(page, 'utf8').replace(/(["(])\/(app\/|favicon|apple-touch|manifest)/g, '$1./$2'));
console.log(existsSync(join(root, 'build-demo/index.html')) ? 'Demo built in build-demo/' : 'Demo build failed');
