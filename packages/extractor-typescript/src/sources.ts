import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { STANDARD_LIBRARY_PACKAGE } from '@arch-typing/schema';
import type { SourceFile } from 'typescript/ast';
import type { Program } from 'typescript/sync';

/** Knows which files belong to the project, and which package every other file is from. */
export class Sources {
    readonly #program: Program;
    readonly #root: string;
    readonly #packages = new Map<string, string | undefined>();

    /** `root` is absolute and uses forward slashes, like all paths of the compiler. */
    constructor(program: Program, root: string) {
        this.#program = program;
        this.#root = root;
    }

    /** The source files of the project itself, sorted by path. */
    projectFiles(): SourceFile[] {
        const rootFiles = new Set<string>(this.#program.getRootFileNames());
        return this.#program
            .getSourceFileNames()
            .filter((name) => this.#isInside(name) && (rootFiles.has(name) || !/\.d\.[cm]?ts$/.test(name)) && !name.endsWith('.json'))
            .sort()
            .flatMap((name) => this.#program.getSourceFile(name) ?? []);
    }

    relative(file: SourceFile): string {
        return posix.relative(this.#root, file.fileName);
    }

    /** The package a file is from, or undefined for a file of the project. */
    packageOf(file: SourceFile): string | undefined {
        const { fileName } = file;
        if (!this.#packages.has(fileName)) this.#packages.set(fileName, this.#findPackage(file));
        return this.#packages.get(fileName);
    }

    #isInside(fileName: string): boolean {
        return fileName.startsWith(`${this.#root}/`) && !fileName.includes('/node_modules/');
    }

    #findPackage(file: SourceFile): string | undefined {
        const { fileName } = file;
        if (this.#program.isSourceFileDefaultLibrary(file)) return STANDARD_LIBRARY_PACKAGE;
        const [, installed] = fileName.match(/.*\/node_modules\/((?:@[^/]+\/)?[^/]+)/) ?? [];
        if (installed === '@types/node') return STANDARD_LIBRARY_PACKAGE;
        // Types for a package that has none: "@types/react" is react, "@types/babel__core" is @babel/core.
        if (installed?.startsWith('@types/')) return installed.slice(7).replace(/^(.+)__/, '@$1/');
        if (installed) return installed;
        if (this.#isInside(fileName)) return undefined;
        return nameOfWorkspacePackage(fileName);
    }
}

/** Another package of the same repository is linked, so its files are outside of node_modules. */
function nameOfWorkspacePackage(fileName: string): string {
    for (let folder = posix.dirname(fileName); ; folder = posix.dirname(folder)) {
        const manifest = posix.join(folder, 'package.json');
        if (existsSync(manifest)) {
            const { name } = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: unknown };
            if (typeof name === 'string') return name;
        }
        if (folder === posix.dirname(folder)) return posix.basename(posix.dirname(fileName));
    }
}
