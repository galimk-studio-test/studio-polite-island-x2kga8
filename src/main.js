import { connect } from '@here-io/studio';
import './styles.css';

/** @typedef {{ symbol: string, price: number, currency: string, source: string }} Quote */
/** @typedef {{ status: number, ok: boolean, json: () => Promise<unknown> }} ConnectorResponse */

const CONNECTOR_NAME = 'HERE Studio Connector';
const SYMBOL = 'MSFT';
const app = document.querySelector('#app');

const header = document.createElement('header');
header.className = 'widget-header';
const title = document.createElement('h1');
title.textContent = 'Stock quote';
const refreshButton = document.createElement('button');
refreshButton.type = 'button';
refreshButton.className = 'refresh-button';
refreshButton.textContent = 'Refresh';
refreshButton.setAttribute('aria-label', 'Refresh MSFT stock quote');
header.append(title, refreshButton);

const body = document.createElement('main');
body.className = 'widget-body';
const quote = document.createElement('p');
quote.id = 'quote';
quote.className = 'quote';
quote.setAttribute('aria-live', 'polite');
quote.setAttribute('aria-atomic', 'true');
const status = document.createElement('div');
status.className = 'state-panel';
status.setAttribute('role', 'status');
status.setAttribute('aria-live', 'polite');
body.append(quote, status);
app.replaceChildren(header, body);

/** @param {'loading' | 'empty' | 'error' | 'data' | 'stale'} state */
function showState(state) {
    status.classList.remove('is-visible');
    status.className = `state-panel state-${state} is-visible`;
    if (state === 'loading') {
        status.textContent = 'Loading quote…';
    } else if (state === 'empty') {
        status.textContent = 'Press Refresh to load the latest quote.';
    } else if (state === 'error') {
        status.textContent = 'The quote could not be loaded. Please try again.';
    } else if (state === 'stale') {
        status.textContent = 'Quote may be out of date.';
    } else {
        status.textContent = '';
    }
}

/** @param {string} message @param {string} code */
function makeCodedError(message, code) {
    const error = new Error(message);
    error.code = code;
    return error;
}

/** @param {unknown} value @returns {Quote} */
function sanitizeQuote(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw makeCodedError('The quote response was invalid.', 'INVALID_QUOTE_RESPONSE');
    }
    const row = /** @type {Record<string, unknown>} */ (value);
    const { symbol, price, currency, source } = row;
    if (typeof symbol !== 'string' || symbol.trim() === '' ||
        typeof currency !== 'string' || currency.trim() === '' ||
        typeof source !== 'string' || source.trim() === '' ||
        typeof price !== 'number' || !Number.isFinite(price)) {
        throw makeCodedError('The quote response was incomplete.', 'INVALID_QUOTE_RESPONSE');
    }
    return { symbol: symbol.trim(), price, currency: currency.trim(), source: source.trim() };
}

/** @param {Quote} item */
function renderQuote(item) {
    quote.textContent = [item.symbol, String(item.price), item.currency, item.source].join(' ');
}

function broadcastInstrument() {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        const result = window.fdc3.broadcast({ type: 'fdc3.instrument', id: { ticker: SYMBOL } });
        if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
        // Interop is optional; quote refresh must continue.
    }
}

async function refreshQuote() {
    quote.textContent = '';
    quote.removeAttribute('data-error-code');
    showState('loading');

    try {
        const connectors = await connect();
        const available = await connectors.list();
        const connector = available.find((item) => item.name === CONNECTOR_NAME && item.kind === 'rest');
        if (!connector) {
            throw makeCodedError('The quote connector is unavailable.', 'CONNECTOR_NOT_FOUND');
        }

        /** @type {ConnectorResponse} */
        const response = await connectors.fetch(connector.connectorId, 'quote', { query: { symbol: SYMBOL } });
        if (!response.ok) {
            throw makeCodedError('The quote service could not complete the request.', `HTTP_${response.status}`);
        }
        const result = sanitizeQuote(await response.json());
        renderQuote(result);
        showState('data');
        broadcastInstrument();
    } catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
        quote.textContent = 'Unable to load the quote. Please try Refresh again.';
        quote.setAttribute('data-error-code', code == null ? '' : String(code));
        showState('error');
    }
}

refreshButton.addEventListener('click', refreshQuote);
showState('empty');

function initFdc3() {
    if (typeof window.fdc3 === 'undefined') return;
    try {
        window.fdc3.addContextListener('fdc3.instrument', (context) => {
            try {
                // This compact widget is intentionally fixed to MSFT; received contexts do not change its request.
                const ticker = context?.id?.ticker;
                if (typeof ticker === 'string' && ticker.toUpperCase() === SYMBOL) return;
            } catch {
                // Ignore malformed or irrelevant context.
            }
        });
    } catch {
        // The widget remains usable if FDC3 listener registration is unavailable.
    }
}

initFdc3();

function applyThemeColors() {
    const theme = getComputedStyle(document.documentElement);
    app.style.color = theme.getPropertyValue('--color-text').trim();
    app.style.backgroundColor = theme.getPropertyValue('--color-bg').trim();
}

const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
colorScheme.addEventListener('change', applyThemeColors);
new MutationObserver(applyThemeColors).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
});
applyThemeColors();
