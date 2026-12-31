import type { Contract, ContractKind } from '@arch-typing/schema';
import { type Node, SyntaxKind } from 'typescript/ast';
import {
    isCallExpression,
    isDecorator,
    isIdentifier,
    isObjectLiteralExpression,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isStringLiteral,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { Sources } from './sources.js';

export const DECORATOR_PACKAGE = '@arch-typing/decorators';

const KINDS = new Map<string, ContractKind | undefined>([
    ['contract', undefined],
    ['service', 'service'],
    ['data', 'data'],
    ['ambient', 'ambient'],
]);

/** Reads contracts from decorators, and from comments on types that cannot have decorators. */
export class ContractReader {
    readonly #sources: Sources;
    /** Finds the real symbol of a name, also through imports. */
    readonly #symbolOf: (node: Node) => Symbol | undefined;

    constructor(sources: Sources, symbolOf: (node: Node) => Symbol | undefined) {
        this.#sources = sources;
        this.#symbolOf = symbolOf;
    }

    read(node: Node): Contract | undefined {
        const modifiers = 'modifiers' in node ? (node.modifiers as readonly Node[] | undefined) : undefined;
        for (const modifier of modifiers ?? []) {
            const contract = this.#fromDecorator(modifier);
            if (contract) return contract;
        }
        return fromComment(node);
    }

    /** The name of the decorator, if it is one of ours. */
    decoratorName(node: Node): string | undefined {
        if (!isDecorator(node) || !isCallExpression(node.expression)) return undefined;
        const { expression } = node.expression;
        const declaration = this.#symbolOf(isPropertyAccessExpression(expression) ? expression.name : expression)?.declarations[0]?.resolve();
        if (!declaration || this.#sources.packageOf(declaration.getSourceFile()) !== DECORATOR_PACKAGE) return undefined;
        const name = (declaration as { name?: Node }).name;
        return name && isIdentifier(name) && KINDS.has(name.text) ? name.text : undefined;
    }

    #fromDecorator(node: Node): Contract | undefined {
        const name = this.decoratorName(node);
        if (name === undefined || !isDecorator(node) || !isCallExpression(node.expression)) return undefined;
        const [scope, options] = node.expression.arguments;
        if (!scope || !isStringLiteral(scope)) throw new Error(`${this.#place(node)}: @${name} needs its scope as a plain text, such as @${name}('team').`);
        let internal: boolean | undefined;
        if (options && isObjectLiteralExpression(options)) {
            for (const property of options.properties) {
                if (!isPropertyAssignment(property) || property.name.getText() !== 'internal') continue;
                if (property.initializer.kind === SyntaxKind.TrueKeyword) internal = true;
                if (property.initializer.kind === SyntaxKind.FalseKeyword) internal = false;
            }
        }
        return toContract(name, scope.text, internal);
    }

    #place(node: Node): string {
        const file = node.getSourceFile();
        return `${this.#sources.relative(file)}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    }
}

/** For example `@service team internal`. */
function fromComment(node: Node): Contract | undefined {
    for (const { tags } of node.jsDoc ?? []) {
        for (const tag of tags ?? []) {
            const name = tag.tagName.text;
            if (!KINDS.has(name)) continue;
            const [, scope, internal] = (tag.comment ?? []).map(({ text }) => text).join('').trim().match(/^(\S+)(?:\s+(internal))?\s*(?:\n|$)/) ?? [];
            // Other tools use tags with these names too, so only accept exactly this form.
            if (scope !== undefined) return toContract(name, scope, internal !== undefined || undefined);
        }
    }
    return undefined;
}

function toContract(name: string, scope: string, internal: boolean | undefined): Contract {
    const kind = KINDS.get(name);
    return { ...(kind && { kind }), scope, ...(internal !== undefined && { internal }) };
}
