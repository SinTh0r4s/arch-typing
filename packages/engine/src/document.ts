import {
    COMPONENT_DOCUMENT_VERSION,
    type CodeElement,
    type CodeReference,
    type Component,
    type ComponentDocument,
    type ContractKind,
    type TypeSignature,
    type Use,
} from '@arch-typing/schema';
import type { Inference } from './infer.js';
import { compare, type Declaration, type Member, mentionedTypes, type Model, type TypeNode, withSupertypes } from './model.js';
import { nest } from './nesting.js';
import { highest, lowest, type Scopes, widest } from './scopes.js';

export function buildDocument(model: Model, inference: Inference, scopes: Scopes, revision: string | undefined): ComponentDocument {
    const components = new Map<string, Component>();
    const significance = findSignificance(model, inference, scopes);
    for (const [id, { scope, internal }] of significance) {
        const type = model.types.get(id)!;
        const promotion = inference.promotions.get(id);
        components.set(id, {
            id,
            name: type.fact.name,
            kind: kindOf(type, model),
            scope,
            internal,
            external: false,
            origin: inference.contracts.origins.get(id) ?? 'promoted',
            ...(promotion && { promotion }),
            closure: [],
            implementation: [],
            components: [],
            uses: [],
        });
    }
    addCode(model, inference, components);
    addPackages(model, components, widest(scopes));
    addUses(model, inference, components);

    return {
        formatVersion: COMPONENT_DOCUMENT_VERSION,
        ...(revision !== undefined && { revision }),
        scopes: { ...scopes },
        components: nest([...components.values()], inference.contracts, scopes),
        unassigned: [...model.declarations.values()]
            .filter(({ id, type }) => (type === 'function' || type === 'property') && !isInCode(id, model))
            .map(codeElement)
            .sort(byId),
    };
}

const byId = (a: { id: string }, b: { id: string }) => compare(a.id, b.id);

const isInCode = (id: string, model: Model) => model.typeOf(id) !== undefined || model.packageOf(id) !== undefined;

const codeElement = ({ id, reference }: Declaration): CodeElement => ({ id, ...(reference && { reference }) });

/** Types that expose a property are data, also if the property is inherited. All others are services. */
function kindOf(type: TypeNode, model: Model): ContractKind {
    if (type.contract?.kind) return type.contract.kind;
    if (type.fact.aliasOf) return 'data';
    const exposesProperty = [...withSupertypes(type, model)].some(({ members }) =>
        members.some((member) => member.type === 'property' && member.isPublic),
    );
    return exposesProperty ? 'data' : 'service';
}

function findSignificance(model: Model, { contracts, promotions }: Inference, scopes: Scopes) {
    const result = new Map<string, { scope: string; internal: boolean }>();
    for (const [id, origin] of contracts.origins) {
        const sources = origin === 'contract' ? [model.types.get(id)!] : contracts.parents.get(id)!;
        result.set(id, {
            scope: highest(sources.map(({ contract }) => contract!.scope), scopes)!,
            internal: sources.every(({ contract }) => contract!.internal === true),
        });
    }
    for (const [id, { reason, usedBy }] of promotions) {
        if (usedBy.length === 0) result.set(id, { scope: widest(scopes), internal: reason === 'shared implementation' });
    }
    // Promotions can be used by other promotions, so repeat until nothing changes.
    for (let changed = true; changed; ) {
        changed = false;
        for (const [id, { reason, usedBy }] of promotions) {
            const users = usedBy.flatMap((user) => result.get(user) ?? []);
            if (users.length === 0) continue;
            const before = result.get(id);
            const scope = lowest(users.map((user) => user.scope), scopes)!;
            const internal = reason === 'shared implementation' || users.some((user) => user.internal);
            if (before?.scope === scope && before.internal === internal) continue;
            result.set(id, { scope, internal });
            changed = true;
        }
    }
    // Promotions that only use each other have nothing to take a scope from.
    for (const [id, { reason }] of promotions) {
        if (!result.has(id)) result.set(id, { scope: widest(scopes), internal: reason === 'shared implementation' });
    }
    return new Map([...result].sort(([a], [b]) => compare(a, b)));
}

function signatureOf(fact: Declaration & { type: 'class' }, members: readonly Member[]): TypeSignature {
    return {
        id: fact.id,
        name: fact.name,
        ...(fact.aliasOf && { aliasOf: fact.aliasOf }),
        members: members
            .filter(({ isPublic }) => isPublic)
            .map((member) => {
                const { id, name, reference } = member;
                if (member.type === 'property') {
                    const { types, typeStr } = member;
                    return { type: 'property' as const, id, name, types, typeStr, ...(reference && { reference }) };
                }
                const { parameters, returnTypes, returnTypeStr, isConstructor } = member;
                return {
                    type: 'function' as const,
                    id,
                    name,
                    parameters,
                    returnTypes,
                    returnTypeStr,
                    isConstructor,
                    ...(reference && { reference }),
                };
            }),
        ...(fact.reference && { reference: fact.reference }),
    };
}

/** The closure holds public signatures. Everything else in the component's types is implementation. */
function addCode(model: Model, { closureOf, componentOf }: Inference, components: ReadonlyMap<string, Component>): void {
    for (const type of model.types.values()) {
        const { closure, implementation } = components.get(componentOf.get(type.id)!)!;
        if (closureOf.has(type.id)) {
            closure.push(signatureOf(type.fact, type.members));
            implementation.push(...type.members.filter(({ isPublic }) => !isPublic).map(codeElement));
        } else {
            implementation.push(codeElement(type.fact), ...type.members.map(codeElement));
        }
        implementation.push(...type.inner.map(codeElement));
    }
    for (const { implementation } of components.values()) implementation.sort(byId);
}

function addPackages(model: Model, components: Map<string, Component>, scope: string): void {
    const membersOf = new Map<string, Member[]>();
    for (const declaration of model.declarations.values()) {
        if (declaration.type !== 'function' && declaration.type !== 'property') continue;
        if (declaration.owner === undefined || model.packageOf(declaration.id) === undefined) continue;
        const members = membersOf.get(declaration.owner);
        if (members) members.push(declaration);
        else membersOf.set(declaration.owner, [declaration]);
    }
    for (const declaration of [...model.declarations.values()].sort(byId)) {
        const name = model.packageOf(declaration.id);
        if (name === undefined) continue;
        let component = components.get(name);
        if (!component) {
            component = {
                id: name,
                name,
                scope,
                internal: false,
                external: true,
                origin: 'package',
                closure: [],
                implementation: [],
                components: [],
                uses: [],
            };
            components.set(component.id, component);
        }
        if (declaration.type === 'class') {
            component.closure.push(signatureOf(declaration, (membersOf.get(declaration.id) ?? []).sort(byId)));
        }
    }
}

/** Uses come from the code itself, not from the trimmed contract graph. */
function addUses(model: Model, { componentOf }: Inference, components: ReadonlyMap<string, Component>): void {
    const componentIdOf = (id: string): string | undefined => {
        const name = model.packageOf(id);
        if (name !== undefined) return name;
        const type = model.typeOf(id);
        return type && componentOf.get(type.id);
    };
    const known = new Set<string>();
    const addUse = (kind: Use['kind'], from: string, to: string, reference: CodeReference | undefined) => {
        const source = componentIdOf(from);
        const target = componentIdOf(to);
        if (source === undefined || target === undefined || source === target || !reference) return;
        const component = components.get(source)!;
        if (component.external) return;
        const key = JSON.stringify([kind, from, to, reference.file, reference.startLine, reference.startColumn]);
        if (known.has(key)) return;
        known.add(key);
        component.uses.push({ target, kind, from, to, reference });
    };

    for (const type of model.types.values()) {
        for (const member of [...type.members, ...type.inner]) {
            for (const mentioned of mentionedTypes(member)) {
                addUse('signature', member.id, mentioned, member.reference ?? type.fact.reference);
            }
        }
        for (const { id, reference } of type.supertypes) addUse('supertype', type.id, id, reference ?? type.fact.reference);
    }
    for (const { kind, source, target, reference } of model.usages) addUse(kind, source, target, reference);

    for (const { uses } of components.values()) {
        uses.sort(
            (a, b) =>
                compare(a.reference.file, b.reference.file) ||
                a.reference.startLine - b.reference.startLine ||
                a.reference.startColumn - b.reference.startColumn ||
                compare(a.from, b.from) ||
                compare(a.to, b.to) ||
                compare(a.kind, b.kind),
        );
    }
}
