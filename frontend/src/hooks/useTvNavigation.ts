import type { Map as MapLibreMap } from 'maplibre-gl';
import { useEffect } from 'react';

const PAN_STEP_PX = 200;

function isEditableElement(el: Element | null): boolean {
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    return (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (el as HTMLElement).isContentEditable
    );
}

/**
 * Keyboard / Smart TV remote D-pad navigation for map pan/zoom and Sidebar focus stepping.
 */
export function useTvNavigation(mapInstance: MapLibreMap | null): void {
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            const activeEl = document.activeElement;
            if (isEditableElement(activeEl)) return;

            const sidebarEl = document.getElementById('aethra-sidebar');
            const sidebarOpen = sidebarEl?.dataset.open === 'true';

            if (event.key === 'Escape' && sidebarOpen) {
                window.dispatchEvent(new CustomEvent('aethra:close-sidebar'));
                return;
            }

            if (sidebarOpen && sidebarEl?.contains(activeEl)) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    const focusables = Array.from(
                        sidebarEl.querySelectorAll<HTMLElement>(
                            'button:not(:disabled), [tabindex="0"]'
                        )
                    ).filter((el) => el.offsetParent !== null);
                    const idx = focusables.indexOf(activeEl as HTMLElement);
                    if (idx !== -1) {
                        event.preventDefault();
                        const delta = event.key === 'ArrowDown' ? 1 : -1;
                        const nextIdx = (idx + delta + focusables.length) % focusables.length;
                        focusables[nextIdx]?.focus();
                        focusables[nextIdx]?.scrollIntoView({
                            block: 'nearest',
                            behavior: 'smooth'
                        });
                    }
                    return;
                }
            }

            if (!mapInstance) return;

            switch (event.key) {
                case 'ArrowUp':
                    event.preventDefault();
                    mapInstance.panBy([0, -PAN_STEP_PX], { duration: 250 });
                    break;
                case 'ArrowDown':
                    event.preventDefault();
                    mapInstance.panBy([0, PAN_STEP_PX], { duration: 250 });
                    break;
                case 'ArrowLeft':
                    event.preventDefault();
                    mapInstance.panBy([-PAN_STEP_PX, 0], { duration: 250 });
                    break;
                case 'ArrowRight':
                    event.preventDefault();
                    mapInstance.panBy([PAN_STEP_PX, 0], { duration: 250 });
                    break;
                case '+':
                case '=':
                    event.preventDefault();
                    mapInstance.zoomTo(mapInstance.getZoom() + 0.5, { duration: 250 });
                    break;
                case '-':
                case '_':
                    event.preventDefault();
                    mapInstance.zoomTo(mapInstance.getZoom() - 0.5, { duration: 250 });
                    break;
                default:
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [mapInstance]);
}
