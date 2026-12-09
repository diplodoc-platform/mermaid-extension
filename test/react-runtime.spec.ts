import type {InitConfig, LayoutLoaders, RunOptions} from '../src/types';

import {beforeEach, expect, it, vi} from 'vitest';

import {useMermaid as getRenderer, MermaidRuntime as renderRuntime} from '../src/react';

const effects: (() => (() => void) | void)[] = [];
const initialize = vi.fn<(config: InitConfig) => void>();
const registerLayoutLoaders = vi.fn<(loaders: LayoutLoaders) => void>();
const run = vi.fn<(options?: RunOptions) => Promise<void>>();
const firstLayout = [{name: 'first-layout', loader: vi.fn()}];
const secondLayout = [{name: 'second-layout', loader: vi.fn()}];

vi.mock('react', () => ({
    useCallback: <T>(callback: T) => callback,
    useEffect: (effect: () => (() => void) | void) => effects.push(effect),
    useState: () => [{initialize, registerLayoutLoaders, run}],
}));

function start(props: Parameters<typeof renderRuntime>[0]) {
    renderRuntime(props);
    const cleanup = effects.at(-1)?.();
    if (!cleanup) throw new Error('Missing effect cleanup');
    return cleanup;
}

async function getRenderSignal() {
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    const signal = run.mock.lastCall?.[0]?.signal;
    if (!signal) throw new Error('Missing render signal');
    return signal;
}

function pauseNextRender() {
    let resume!: () => void;
    run.mockReturnValueOnce(
        new Promise<void>((resolve) => {
            resume = resolve;
        }),
    );
    return resume;
}

beforeEach(() => {
    effects.length = 0;
    vi.clearAllMocks();
    run.mockReset().mockResolvedValue(undefined);
});

it('aborts the render on cleanup without aborting the caller signal', async () => {
    const caller = new AbortController();
    const cleanup = start({signal: caller.signal});
    const renderSignal = await getRenderSignal();

    expect(renderSignal.aborted).toBe(false);
    cleanup();

    expect(renderSignal.aborted).toBe(true);
    expect(caller.signal.aborted).toBe(false);
});

it('honors caller cancellation during rendering', async () => {
    const caller = new AbortController();
    const cleanup = start({signal: caller.signal});
    const renderSignal = await getRenderSignal();

    expect(renderSignal.aborted).toBe(false);
    caller.abort();
    expect(renderSignal.aborted).toBe(true);

    cleanup();
});

it('serializes layout registration, initialization and rendering across consumers', async () => {
    const resumeFirst = pauseNextRender();
    const firstConfig = {theme: 'base'} as const;
    const secondConfig = {theme: 'dark'} as const;
    const firstOptions = {querySelector: '.first'};
    const secondOptions = {querySelector: '.second'};
    const first = getRenderer()(firstConfig, firstOptions, firstLayout);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    const second = getRenderer()(secondConfig, secondOptions, secondLayout);
    await Promise.resolve();
    const callsWhileFirstRuns = {
        register: registerLayoutLoaders.mock.calls.slice(),
        initialize: initialize.mock.calls.slice(),
        run: run.mock.calls.slice(),
    };
    resumeFirst();
    await Promise.all([first, second]);

    expect(callsWhileFirstRuns).toEqual({
        register: [[firstLayout]],
        initialize: [[firstConfig]],
        run: [[firstOptions]],
    });
    expect(registerLayoutLoaders.mock.calls).toEqual([[firstLayout], [secondLayout]]);
    expect(initialize.mock.calls).toEqual([[firstConfig], [secondConfig]]);
    expect(run.mock.calls).toEqual([[firstOptions], [secondOptions]]);
});

it.each([false, true])('skips an aborted render, already aborted: %s', async (alreadyAborted) => {
    const resumeFirst = pauseNextRender();
    const firstConfig = {theme: 'base'} as const;
    const firstOptions = {querySelector: '.first'};
    const first = getRenderer()(firstConfig, firstOptions);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));

    const caller = new AbortController();
    if (alreadyAborted) caller.abort();
    const cleanup = start({signal: caller.signal, layoutLoaders: secondLayout, theme: 'dark'});
    if (!alreadyAborted) caller.abort();

    const lastConfig = {theme: 'forest'} as const;
    const lastOptions = {querySelector: '.last'};
    const last = getRenderer()(lastConfig, lastOptions);
    resumeFirst();
    await Promise.all([first, last]);
    cleanup();

    expect(registerLayoutLoaders).not.toHaveBeenCalled();
    expect(initialize.mock.calls).toEqual([[firstConfig], [lastConfig]]);
    expect(run.mock.calls).toEqual([[firstOptions], [lastOptions]]);
});

it('reports the original failure and runs the next queued render', async () => {
    const error = new Error('render failed');
    run.mockRejectedValueOnce(error);

    const first = getRenderer()({theme: 'base'});
    const firstResult = expect(first).rejects.toBe(error);
    const second = getRenderer()({theme: 'dark'});
    const secondResult = expect(second).resolves.toBeUndefined();

    await Promise.all([firstResult, secondResult]);
    expect(initialize.mock.calls).toEqual([[{theme: 'base'}], [{theme: 'dark'}]]);
    expect(run).toHaveBeenCalledTimes(2);
});
