import type {InitConfig, LayoutLoaders, RunOptions} from '../types';

import {useCallback, useEffect, useState} from 'react';

export type RuntimeOptions = {
    layoutLoaders?: LayoutLoaders;
    onError?: (error: unknown) => void;
};

type ReactRunOptions = RunOptions & {
    signal?: AbortSignal;
};

// Every hook instance uses the same Mermaid configuration and DOM runtime.
let renderQueue = Promise.resolve();

function pick<
    O extends Hash,
    P extends string,
    R extends {
        [K in P]: O[K];
    },
>(object: O, props: readonly P[]): R {
    return Object.keys(object).reduce((acc, key) => {
        if ((props as readonly string[]).includes(key)) {
            acc[key] = object[key];
        }

        return acc;
    }, {} as Hash) as R;
}

function omit<
    O extends Hash,
    P extends string,
    R extends {
        [K in keyof Omit<O, P>]: O[K];
    },
>(object: O, props: readonly P[]): R {
    return Object.keys(object).reduce(
        (acc, key) => {
            if (!(props as readonly string[]).includes(key)) {
                acc[key] = object[key];
            }

            return acc;
        },
        {} as Record<string, unknown>,
    ) as R;
}

export function MermaidRuntime(props: InitConfig & ReactRunOptions & RuntimeOptions) {
    const renderMermaid = useMermaid();
    const config = omit(props as Hash, [
        'querySelector',
        'nodes',
        'nonce',
        'signal',
        'onError',
        'layoutLoaders',
    ]);
    const options = pick(props as RunOptions, ['querySelector', 'nodes', 'nonce']);

    useEffect(() => {
        const {signal} = props;
        const controller = new AbortController();
        const abortFromCaller = () => controller.abort(signal?.reason);

        if (signal?.aborted) {
            abortFromCaller();
        } else {
            signal?.addEventListener('abort', abortFromCaller, {once: true});
        }

        renderMermaid(config, {...options, signal: controller.signal}, props.layoutLoaders).catch(
            props.onError || (() => {}),
        );

        return () => {
            signal?.removeEventListener('abort', abortFromCaller);
            controller.abort();
        };
    });

    return null;
}

export function useMermaid() {
    const [mermaid, setMermaid] = useState<Parameters<Callback>[0] | null>(null);
    const render = useCallback(
        async (config: InitConfig, options?: ReactRunOptions, layoutLoaders?: LayoutLoaders) => {
            if (!mermaid) {
                return;
            }

            const renderJob = renderQueue.then(() => {
                if (options?.signal?.aborted) {
                    return;
                }

                if (layoutLoaders) {
                    mermaid.registerLayoutLoaders(layoutLoaders);
                }
                mermaid.initialize(config);
                return mermaid.run(options);
            });
            renderQueue = renderJob.catch(() => {});

            return renderJob;
        },
        [mermaid],
    );

    useEffect(() => {
        (window.mermaidJsonp = window.mermaidJsonp || []).push(setMermaid);

        return () => {
            const index = window.mermaidJsonp.indexOf(setMermaid);
            if (index > -1) {
                window.mermaidJsonp.splice(index, 1);
            }
        };
    }, []);

    return render;
}
