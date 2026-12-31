// Writes samples/webshop-facts.json: the facts an extractor would report for the invented web shop that
// packages/visualizer/samples/webshop.json shows. That file was written by hand, so the engine can be checked
// against it. Contracts only appear where the shop declares them. Everything else is up to the engine.
import { readFileSync, writeFileSync } from 'node:fs';

const shop = JSON.parse(readFileSync(new URL('../../visualizer/samples/webshop.json', import.meta.url), 'utf8'));
const facts = [];
const ids = new Set();
const add = (fact) => {
    if (fact.id !== undefined) {
        if (ids.has(fact.id)) return;
        ids.add(fact.id);
    }
    facts.push(fact);
};
const nameOf = (id) => id.slice(id.lastIndexOf('.') + 1);
const isType = (id) => /^[A-Z]/.test(nameOf(id)) && !/^[A-Z_]+$/.test(nameOf(id));

const components = [];
(function collect(list) {
    for (const component of list) {
        components.push(component);
        collect(component.components);
    }
})(shop.components);

const constructorOf = (id) => `${id}.__init__`;
const addType = (id, reference, extra = {}) => {
    add({ type: 'class', id, name: nameOf(id), isPublic: true, ...extra, reference });
    if (!extra.externalPackage) {
        add({ type: 'function', id: constructorOf(id), owner: id, name: '__init__', isPublic: true, parameters: [], returnTypes: ['none'], returnTypeStr: 'None', isConstructor: true, reference });
    }
};

for (const { id, kind, scope, internal, external, origin, closure, implementation } of components) {
    for (const type of closure) {
        // Ambient is the only kind that has to be declared.
        const contract = { ...(kind === 'ambient' && { kind }), scope, ...(internal && { internal }) };
        addType(type.id, type.reference, {
            ...(external && { externalPackage: id }),
            ...(origin === 'contract' && { contract }),
        });
        for (const { type: kind, ...member } of type.members) add({ type: kind, owner: type.id, isPublic: true, ...member });
    }
    for (const element of implementation) {
        if (isType(element.id)) addType(element.id, element.reference, { owner: id });
        else {
            const { reference } = element;
            add({ type: 'function', id: element.id, owner: id, name: nameOf(element.id), isPublic: false, parameters: [], returnTypes: [], returnTypeStr: '', isConstructor: false, reference });
        }
    }
    if (closure.length === 0) add({ type: 'namespace', id, name: id, isPublic: true, externalPackage: id });
}
for (const { id, reference } of shop.unassigned) {
    add({ type: 'function', id, name: nameOf(id), isPublic: true, parameters: [], returnTypes: ['none'], returnTypeStr: 'None', isConstructor: false, reference });
}
for (const { uses } of components) {
    for (const { kind, from, to, reference } of uses) {
        if (kind === 'supertype') add({ type: 'supertype', subtype: from, supertype: to, reference });
        if (kind === 'access') add({ type: 'access_dependency', source: from, target: to, reference });
        // Calling a class creates it.
        const target = isType(to) && ids.has(constructorOf(to)) ? constructorOf(to) : to;
        if (kind === 'call') add({ type: 'call_dependency', source: from, target, reference });
    }
}

const file = { formatVersion: '0.1', language: 'python', revision: shop.revision, facts };
writeFileSync(new URL('../samples/webshop-facts.json', import.meta.url), `${JSON.stringify(file, null, 2)}\n`);
