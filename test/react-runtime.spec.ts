import type {RunOptions} from '../src/types';

import {beforeEach, expect, it, vi} from 'vitest';

import {MermaidRuntime as renderRuntime} from '../src/react';

const effects: (() => (() => void) | void)[] = [];
const run = vi.fn<(options?: RunOptions) => Promise<void>>().mockResolvedValue(undefined);

vi.mock('react', () => ({
    useCallback: <T>(callback: T) => callback,
    useEffect: (effect: () => (() => void) | void) => effects.push(effect),
    useState: () => [{initialize: vi.fn(), run}],
}));

function start(signal?: AbortSignal) {
    renderRuntime({signal});
    const cleanup = effects.at(-1)?.();
    const renderSignal = run.mock.lastCall?.[0]?.signal;
    if (!renderSignal || !cleanup) throw new Error('Missing render signal or effect cleanup');

    return {renderSignal, cleanup};
}

beforeEach(() => {
    effects.length = 0;
    run.mockClear();
});

it('aborts the render on cleanup without aborting the caller signal', () => {
    const caller = new AbortController();
    const {renderSignal, cleanup} = start(caller.signal);

    expect(renderSignal.aborted).toBe(false);
    cleanup();

    expect(renderSignal.aborted).toBe(true);
    expect(caller.signal.aborted).toBe(false);
});

it.each([false, true])('honors caller cancellation, already aborted: %s', (alreadyAborted) => {
    const caller = new AbortController();
    if (alreadyAborted) caller.abort();

    const {renderSignal, cleanup} = start(caller.signal);
    expect(renderSignal.aborted).toBe(alreadyAborted);
    if (!alreadyAborted) caller.abort();
    expect(renderSignal.aborted).toBe(true);

    cleanup();
});
