import type {ExposedAPI, InitConfig} from '../types';
import type {MermaidConfig} from 'mermaid';

import elkLayouts from '@mermaid-js/layout-elk';
import mermaid from 'mermaid';
import dedent from 'ts-dedent';

import {bindZoomOptions, resetZoom, zoomBehavior} from './zoom';

const DEFAULT_MERMAID_CONFIG: MermaidConfig = {
    startOnLoad: false,
    // To avoid breaking changes after updating to https://github.com/mermaid-js/mermaid/releases/tag/v11.0.0
    gitGraph: {useMaxWidth: false},
    sankey: {useMaxWidth: false},
    theme: 'forest',
};

mermaid.registerLayoutLoaders(elkLayouts);
mermaid.initialize(DEFAULT_MERMAID_CONFIG);

const jsonp = (window.mermaidJsonp = window.mermaidJsonp || []);
const queue = jsonp.splice(0, jsonp.length);

jsonp.push = function (...args) {
    args.forEach((callback) => {
        queue.push(callback);
        unqueue();
    });

    return queue.length;
};

let processing = false;
let nextRenderId = 0;

function unqueue() {
    if (!processing) {
        next();
    }
}

async function next(): Promise<void> {
    processing = true;

    const callback = queue.shift();
    if (callback) {
        await callback({
            run: async ({querySelector = '.mermaid', nodes, nonce, signal} = {}) => {
                const nodesList: Element[] = Array.from(
                    nodes || document.querySelectorAll(querySelector),
                );
                const {zoom = false} = mermaid.mermaidAPI.getConfig() as InitConfig;

                for (const element of nodesList) {
                    if (signal?.aborted) return;

                    const id = `mermaid-${Date.now()}-${nextRenderId++}`;
                    const content = decodeURIComponent(element.getAttribute('data-content') || '');
                    let dedentedContent = dedent(content);

                    if (content.replace(/\n*$/, '').endsWith(' ')) {
                        dedentedContent += ' ';
                    }
                    const text = dedentedContent.trimStart().replace(/<br\s*\/?>/gi, '<br/>');

                    // Mermaid clears the container it receives before rendering. Keep the
                    // displayed diagram in place while Mermaid measures the replacement.
                    const renderContainer = element.ownerDocument.createElement('div');
                    const width = element.clientWidth;
                    renderContainer.setAttribute('aria-hidden', 'true');
                    Object.assign(renderContainer.style, {
                        position: 'fixed',
                        top: '0',
                        left: '0',
                        visibility: 'hidden',
                        pointerEvents: 'none',
                        width: width ? `${width}px` : '100%',
                    });

                    let svg: string, bindFunctions: ((element: Element) => void) | undefined;
                    try {
                        element.ownerDocument.body.append(renderContainer);
                        const result = await mermaid.render(id, text, renderContainer);
                        svg = result.svg;
                        bindFunctions = result.bindFunctions;
                    } catch {
                        continue;
                    } finally {
                        renderContainer.remove();
                    }

                    if (signal?.aborted) return;

                    let svgWithNonce = svg;
                    if (nonce) {
                        svgWithNonce = svgWithNonce.replace(/<style>/g, `<style nonce="${nonce}">`);
                    }
                    // A diagram can be activated again while the render is queued.
                    resetZoom(element);
                    element.innerHTML = svgWithNonce;

                    if (bindFunctions) {
                        bindFunctions(element);
                    }

                    bindZoomOptions(element as HTMLElement, zoom, signal);
                }
            },
            initialize: (config) => {
                mermaid.initialize({
                    ...DEFAULT_MERMAID_CONFIG,
                    ...(config as MermaidConfig),
                });

                const {zoom} = mermaid.mermaidAPI.getConfig() as InitConfig;

                document.removeEventListener('click', zoomBehavior);
                if (zoom) {
                    document.addEventListener('click', zoomBehavior);
                }
            },
            render: mermaid.render,
            parseError: mermaid.parseError,
            parse: mermaid.parse,
            setParseErrorHandler: mermaid.setParseErrorHandler,
            registerLayoutLoaders: mermaid.registerLayoutLoaders,
        } as ExposedAPI);

        return next();
    }

    processing = false;
}

unqueue();
