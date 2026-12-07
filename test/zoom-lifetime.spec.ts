// @vitest-environment jsdom
import {describe, expect, it} from 'vitest';

import {bindZoomOptions, resetZoom, zoomBehavior} from '../src/runtime/zoom';

function diagram(signal?: AbortSignal) {
    const node = document.createElement('div');
    node.innerHTML = '<svg viewBox="0 0 160 80"></svg>';
    document.body.appendChild(node);
    bindZoomOptions(node, {bindKeys: true, showMenu: true, inlineStyle: false}, signal);
    return node;
}

function activate(node: HTMLElement) {
    const svg = node.querySelector('svg');
    if (!svg) throw new Error('Missing fixture SVG');
    svg.addEventListener('click', zoomBehavior, {once: true});
    svg.dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

describe('zoom lifetime', () => {
    it('releases the active diagram and held menu control on abort', () => {
        const owner = new AbortController();
        const node = diagram(owner.signal);
        activate(node);
        const zoomIn = node.querySelector('[data-action="zoomin"]');
        if (!zoomIn) throw new Error('Missing zoom control');
        zoomIn.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
        owner.abort();

        expect(node.dataset.mermaidZoomEnabled).toBe('0');
        expect(node.querySelector('.mermaid-zoom-interaction')).toBeNull();
        const event = new KeyboardEvent('keydown', {code: 'KeyE', cancelable: true});
        expect(document.dispatchEvent(event)).toBe(true);
    });

    it('keeps unsignalled diagrams usable when switching or replacing a rendered SVG', () => {
        const first = diagram();
        const second = diagram();
        activate(first);
        activate(second);
        expect(first.dataset.mermaidZoomEnabled).toBe('0');
        expect(second.dataset.mermaidZoomEnabled).toBe('1');

        resetZoom(first);
        expect(second.dataset.mermaidZoomEnabled).toBe('1');
        second.replaceChildren();
        resetZoom(second);
        resetZoom(second);
        expect(second.dataset.mermaidZoomEnabled).toBe('0');
    });
});
