import type {InitConfig, LayoutLoaders, RunOptions} from '../types';

import {useCallback, useEffect, useState} from 'react';

export type RuntimeOptions = {
    layoutLoaders?: LayoutLoaders;
    onError?: (error: unknown) => void;
};

export function MermaidRuntime(props: InitConfig & RunOptions & RuntimeOptions) {
    const renderMermaid = useMermaid();
    const {querySelector, nodes, nonce, signal, layoutLoaders, onError, ...config} = props;

    useEffect(() => {
        const controller = new AbortController();
        const abortFromCaller = () => controller.abort(signal?.reason);

        if (signal?.aborted) {
            abortFromCaller();
        } else {
            signal?.addEventListener('abort', abortFromCaller, {once: true});
        }

        renderMermaid(
            config,
            {querySelector, nodes, nonce, signal: controller.signal},
            layoutLoaders,
        ).catch(onError || (() => {}));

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
        async (config: InitConfig, options?: RunOptions, layoutLoaders?: LayoutLoaders) => {
            if (mermaid) {
                if (layoutLoaders) {
                    mermaid.registerLayoutLoaders(layoutLoaders);
                }
                mermaid.initialize(config);
                return mermaid.run(options);
            }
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
