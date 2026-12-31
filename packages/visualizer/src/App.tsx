import { ReactFlowProvider } from '@xyflow/react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import type { Filters } from './graph.js';
import { GraphView } from './GraphView.js';
import { type LoadedDocument, loadFile, loadFromCommandLine, loadSample } from './load.js';

const FILTERS: { key: keyof Filters; label: string }[] = [
    { key: 'packages', label: 'Packages' },
    { key: 'standardLibrary', label: 'Standard library' },
    { key: 'ambient', label: 'Ambient' },
];

export function App() {
    const [loaded, setLoaded] = useState<LoadedDocument>();
    const [starting, setStarting] = useState(true);
    const [error, setError] = useState<string>();
    const [filters, setFilters] = useState<Filters>({ packages: true, standardLibrary: false, ambient: false });
    const fileInput = useRef<HTMLInputElement>(null);
    const loads = useRef(0);

    async function load(source: Promise<LoadedDocument | undefined>) {
        const id = ++loads.current;
        try {
            const next = await source;
            if (id !== loads.current) return;
            if (next) setLoaded(next);
            setError(undefined);
        } catch (reason) {
            if (id === loads.current) setError((reason as Error).message);
        }
        setStarting(false);
    }

    useEffect(() => void load(loadFromCommandLine()), []);

    const openDialog = () => fileInput.current?.click();
    const onDrop = (event: DragEvent) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) void load(loadFile(file));
    };

    return (
        <div className="app" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
            <input
                ref={fileInput}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void load(loadFile(file));
                }}
            />
            {loaded ? (
                <>
                    <header>
                        <h1 title={loaded.document.revision && `Revision ${loaded.document.revision}`}>{loaded.name}</h1>
                        <fieldset>
                            <legend>Show</legend>
                            {FILTERS.map(({ key, label }) => (
                                <label key={key}>
                                    <input
                                        type="checkbox"
                                        checked={filters[key]}
                                        onChange={(event) => setFilters({ ...filters, [key]: event.target.checked })}
                                    />
                                    {label}
                                </label>
                            ))}
                        </fieldset>
                        <button type="button" onClick={openDialog}>
                            Open file
                        </button>
                    </header>
                    {error && (
                        <pre className="message error" onClick={() => setError(undefined)}>
                            {error}
                        </pre>
                    )}
                    <ReactFlowProvider key={loads.current}>
                        <GraphView document={loaded.document} filters={filters} />
                    </ReactFlowProvider>
                </>
            ) : (
                !starting && (
                    <main className="start">
                        <h1>Open a component document</h1>
                        <p>Choose the JSON file that the inference engine wrote, or drop it anywhere on this page.</p>
                        <div className="actions">
                            <button type="button" className="primary" onClick={openDialog}>
                                Open file
                            </button>
                            <button type="button" onClick={() => void load(loadSample())}>
                                Use the sample web shop
                            </button>
                        </div>
                        {error && <pre className="error">{error}</pre>}
                    </main>
                )
            )}
        </div>
    );
}
