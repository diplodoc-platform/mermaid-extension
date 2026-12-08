// @vitest-environment jsdom

import type {LayoutLoaderDefinition} from 'mermaid';
import type {ExposedAPI, InitConfig} from '../src/types';

import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';

import {bindZoomOptions, resetZoom, zoomBehavior} from '../src/runtime/zoom';

const mockRender = vi.fn();
const mockRegisterLayoutLoaders = vi.fn();
const elkLayoutsMock = {__elkMock: true};
const config: InitConfig = {zoom: false};

vi.mock('mermaid', () => ({
    default: {
        initialize: vi.fn(),
        mermaidAPI: {
            getConfig: () => config,
        },
        render: mockRender,
        registerLayoutLoaders: mockRegisterLayoutLoaders,
    },
}));

vi.mock('@mermaid-js/layout-elk', () => ({
    default: elkLayoutsMock,
}));

const content =
    'sequenceDiagram%0A%09Alice-%3E%3EBob%3A%20Hi%20Bob%0A%09Bob-%3E%3EAlice%3A%20Hi%20Alice';

describe('Mermaid extension – runtime run()', () => {
    let api: ExposedAPI;
    let initialRegisterCalls: unknown[][];

    beforeAll(async () => {
        const apiPromise = new Promise<ExposedAPI>((resolve) => {
            window.mermaidJsonp = [
                (a: ExposedAPI) => {
                    resolve(a);
                },
            ];
        });
        await import('../src/runtime/index');
        initialRegisterCalls = mockRegisterLayoutLoaders.mock.calls.slice();
        api = await apiPromise;
    });

    beforeEach(() => {
        document.body.innerHTML = '';
        config.zoom = false;
        mockRender.mockReset();
        mockRegisterLayoutLoaders.mockReset();
    });

    it('should render svg into element with valid data-content', async () => {
        document.body.innerHTML = `<div class="mermaid" data-content="${content}"></div>`;

        mockRender.mockResolvedValue({
            svg: '<svg xmlns="http://www.w3.org/2000/svg"><g><rect /></g></svg>',
        });

        await api.run();

        const div = document.querySelector('.mermaid');
        const svg = div?.querySelector('svg');

        expect(svg).toBeTruthy();
        expect(svg?.children.length).toBeGreaterThan(0);
    });

    it('should register elk layouts on module init', () => {
        expect(initialRegisterCalls).toHaveLength(1);
        expect(initialRegisterCalls[0][0]).toBe(elkLayoutsMock);
    });

    it('should expose registerLayoutLoaders that delegates to mermaid', () => {
        const loaders = {elk: vi.fn()} as unknown as LayoutLoaderDefinition[];
        api.registerLayoutLoaders(loaders);

        expect(mockRegisterLayoutLoaders).toHaveBeenCalledWith(loaders);
    });

    it('should continue rendering remaining elements when one fails', async () => {
        document.body.innerHTML = `
            <div class="mermaid" id="first"></div>
            <div class="mermaid" id="second" data-content="${content}"></div>
        `;

        const first = document.getElementById('first');
        if (!first) throw new Error('Missing fixture diagram');
        first.innerHTML = '<svg id="old"></svg>';
        const previous = first.querySelector('svg');
        mockRender
            .mockImplementationOnce(async (_id: string, _text: string, container: Element) => {
                container.innerHTML = '<div>Temporary diagram</div>';
                throw new Error('Parse error');
            })
            .mockResolvedValueOnce({
                svg: '<svg xmlns="http://www.w3.org/2000/svg"><g><rect /></g></svg>',
            });

        await api.run();

        const renderContainer = mockRender.mock.calls[0][2] as Element;
        expect(first.querySelector('svg')).toBe(previous);
        expect(renderContainer.isConnected).toBe(false);

        const second = document.getElementById('second');
        const svg = second?.querySelector('svg');
        expect(svg).toBeTruthy();
        expect(svg?.children.length).toBeGreaterThan(0);
    });

    it('releases zoom activated on the old SVG while a render is pending', async () => {
        const node = document.createElement('div');
        node.innerHTML = '<svg id="old" viewBox="0 0 160 80"></svg>';
        document.body.appendChild(node);
        const zoom = {bindKeys: true, showMenu: true, inlineStyle: false};
        config.zoom = zoom;
        bindZoomOptions(node, zoom);

        const deferred = Promise.withResolvers<{svg: string}>();
        mockRender.mockReturnValueOnce(deferred.promise);
        const running = api.run({nodes: [node]});
        const oldSvg = node.querySelector('#old');
        if (!oldSvg) throw new Error('Missing fixture SVG');
        oldSvg.addEventListener('click', zoomBehavior, {once: true});
        oldSvg.dispatchEvent(new MouseEvent('click', {bubbles: true}));
        expect(node.dataset.mermaidZoomEnabled).toBe('1');

        try {
            deferred.resolve({svg: '<svg id="new" viewBox="0 0 160 80"></svg>'});
            await running;

            expect(node.contains(oldSvg)).toBe(false);
            expect(node.dataset.mermaidZoomEnabled).toBe('0');
            const key = new KeyboardEvent('keydown', {code: 'KeyE', cancelable: true});
            expect(document.dispatchEvent(key)).toBe(true);

            const newSvg = node.querySelector('#new');
            if (!newSvg) throw new Error('Missing replacement SVG');
            newSvg.addEventListener('click', zoomBehavior, {once: true});
            newSvg.dispatchEvent(new MouseEvent('click', {bubbles: true}));
            expect(node.dataset.mermaidZoomEnabled).toBe('1');
        } finally {
            resetZoom(node);
        }
    });

    it('keeps the previous diagram if a replacement render is aborted', async () => {
        const node = document.createElement('div');
        document.body.appendChild(node);
        mockRender.mockResolvedValueOnce({svg: '<svg id="previous"></svg>'});
        const clock = vi.spyOn(Date, 'now').mockReturnValue(123);
        const controller = new AbortController();
        const deferred = Promise.withResolvers<{svg: string}>();

        try {
            await api.run({nodes: [node]});
            const previous = node.querySelector('svg');
            expect(previous).not.toBeNull();

            mockRender.mockImplementationOnce((_id: string, _text: string, container: Element) => {
                // Mermaid clears the supplied element before starting its asynchronous render.
                container.innerHTML = '<div>Temporary diagram</div>';
                return deferred.promise;
            });

            const running = api.run({nodes: [node], signal: controller.signal});
            const renderContainer = mockRender.mock.calls[1][2] as Element;

            try {
                expect(node.querySelector('svg')).toBe(previous);
                expect(renderContainer.isConnected).toBe(true);
            } finally {
                controller.abort();
                deferred.resolve({svg: '<svg id="cancelled"></svg>'});
                await running;
            }

            expect(node.querySelector('svg')).toBe(previous);
            expect(renderContainer.isConnected).toBe(false);
            expect(mockRender.mock.calls[0][0]).not.toBe(mockRender.mock.calls[1][0]);
        } finally {
            clock.mockRestore();
        }
    });

    it('does not inject stale SVG or start subsequent diagrams after a render is aborted', async () => {
        const first = document.createElement('div');
        const second = document.createElement('div');
        const controller = new AbortController();
        const deferred = Promise.withResolvers<{svg: string}>();
        mockRender.mockReturnValueOnce(deferred.promise);
        const running = api.run({nodes: [first, second], signal: controller.signal});

        controller.abort();
        deferred.resolve({svg: '<svg />'});
        await running;

        expect(first.innerHTML).toBe('');
        expect(second.innerHTML).toBe('');
        expect(mockRender).toHaveBeenCalledTimes(1);
    });
});
