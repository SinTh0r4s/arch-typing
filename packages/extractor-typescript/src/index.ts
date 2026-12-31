import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { FACT_FORMAT_VERSION, type FactFile } from '@arch-typing/schema';
import { API } from 'typescript/sync';
import { Declarations } from './declarations.js';
import { FactCollector } from './extract.js';
import { Sources } from './sources.js';

/** Reads the facts of a TypeScript project. `path` is its folder or its tsconfig file. */
export function extractFacts(path: string): FactFile {
    let configFile = resolve(path);
    if (existsSync(configFile) && statSync(configFile).isDirectory()) configFile = resolve(configFile, 'tsconfig.json');
    if (!existsSync(configFile)) throw new Error(`File not found: ${configFile}`);

    const api = new API();
    try {
        // The compiler uses forward slashes on every system.
        const config = configFile.replaceAll('\\', '/');
        const project = api.createSnapshot({ openProjects: [config] }).getConfiguredProject(config);
        if (!project?.configFileName) throw new Error(`Could not open ${configFile}.`);
        const { program, checker } = project;
        const sources = new Sources(program, posix.dirname(project.configFileName));
        if (sources.projectFiles().length === 0) throw new Error(`${configFile} contains no source files.`);

        const facts = new FactCollector(checker, sources, new Declarations(sources)).collect();
        const revision = findRevision(posix.dirname(config));
        return { formatVersion: FACT_FORMAT_VERSION, language: 'typescript', ...(revision !== undefined && { revision }), facts };
    } finally {
        api.close();
    }
}

function findRevision(folder: string): string | undefined {
    try {
        return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || undefined;
    } catch {
        // Not a git repository, or git is not installed.
        return undefined;
    }
}
