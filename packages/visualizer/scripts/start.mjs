// Starts the visualizer and opens it in the browser.
// Usage: pnpm visualize [component-document.json] [--no-open]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2).filter((arg) => arg !== '--');
const open = !args.includes('--no-open');
const file = args.find((arg) => !arg.startsWith('--'));

if (file) {
    // INIT_CWD is the folder the command was typed in. pnpm itself runs the script in the package folder.
    const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
    if (!existsSync(path)) {
        console.error(`File not found: ${path}`);
        process.exit(1);
    }
    process.env.ARCH_TYPING_DOCUMENT = path;
}

let vite;
try {
    vite = await import('vite');
} catch {
    console.error('Dependencies are missing. Run "pnpm install" in the repository first.');
    process.exit(1);
}

const server = await vite.createServer({
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    server: { open },
});
await server.listen();
server.printUrls();
