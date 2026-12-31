import { type ComponentDocument, componentDocumentSchema } from '@arch-typing/schema';
import { z } from 'zod';
import sampleUrl from '../samples/webshop.json?url';

export interface LoadedDocument {
    name: string;
    document: ComponentDocument;
}

export function parseDocument(name: string, text: string): LoadedDocument {
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch (error) {
        throw new Error(`${name} is not valid JSON.\n${(error as Error).message}`);
    }
    const result = componentDocumentSchema.safeParse(json);
    if (!result.success) {
        const problems = z.prettifyError(result.error).split('\n');
        const more = problems.length > 12 ? `\n… and ${problems.length - 12} more lines` : '';
        throw new Error(`${name} is not a component document.\n${problems.slice(0, 12).join('\n')}${more}`);
    }
    return { name, document: result.data };
}

export const loadFile = async (file: File) => parseDocument(file.name, await file.text());

export const loadSample = async () => parseDocument('webshop.json (sample)', await (await fetch(sampleUrl)).text());

/** The file given on the command line, if there is one. */
export async function loadFromCommandLine(): Promise<LoadedDocument | undefined> {
    const response = await fetch('/api/document');
    if (response.status === 404 && response.headers.get('Content-Type') === null) throw new Error(await response.text());
    const name = response.headers.get('X-Document-Name');
    if (!response.ok || name === null) return undefined;
    return parseDocument(decodeURIComponent(name).split(/[\\/]/).at(-1)!, await response.text());
}
