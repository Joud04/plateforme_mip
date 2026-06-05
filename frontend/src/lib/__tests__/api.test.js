import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { API_URL, apiFetch, fetchCurrentUser, apiLogout, fetchSubscription } from '../api.js';

beforeEach(() => {
    localStorage.clear();
    global.fetch = vi.fn();
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe('apiFetch', () => {
    it('envoie credentials:include et préfixe par API_URL', async () => {
        global.fetch.mockResolvedValue({ ok: true });
        await apiFetch('/api/test');
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toBe(`${API_URL}/api/test`);
        expect(opts.credentials).toBe('include');
    });

    it('ajoute le header Authorization Bearer depuis localStorage', async () => {
        localStorage.setItem('token', 'jwt-abc');
        global.fetch.mockResolvedValue({ ok: true });
        await apiFetch('/api/secure');
        const [, opts] = global.fetch.mock.calls[0];
        expect(opts.headers.Authorization).toBe('Bearer jwt-abc');
    });

    it('met Content-Type application/json quand body non-FormData', async () => {
        global.fetch.mockResolvedValue({ ok: true });
        await apiFetch('/api/x', { method: 'POST', body: JSON.stringify({ a: 1 }) });
        const [, opts] = global.fetch.mock.calls[0];
        expect(opts.headers['Content-Type']).toBe('application/json');
    });

    it('ne force pas Content-Type pour un FormData', async () => {
        global.fetch.mockResolvedValue({ ok: true });
        await apiFetch('/api/upload', { method: 'POST', body: new FormData() });
        const [, opts] = global.fetch.mock.calls[0];
        expect(opts.headers['Content-Type']).toBeUndefined();
    });
});

describe('fetchCurrentUser', () => {
    it('retourne l’utilisateur si la réponse est ok', async () => {
        global.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: 1, email: 'a@b.c' }) });
        const u = await fetchCurrentUser();
        expect(u).toEqual({ id: 1, email: 'a@b.c' });
    });
    it('retourne null si réponse non-ok', async () => {
        global.fetch.mockResolvedValue({ ok: false });
        expect(await fetchCurrentUser()).toBeNull();
    });
    it('retourne null si fetch échoue', async () => {
        global.fetch.mockRejectedValue(new Error('réseau'));
        expect(await fetchCurrentUser()).toBeNull();
    });
});

describe('apiLogout', () => {
    it('appelle /api/logout en POST et avale les erreurs', async () => {
        global.fetch.mockRejectedValue(new Error('down'));
        await expect(apiLogout()).resolves.toBeUndefined();
        const [url, opts] = global.fetch.mock.calls[0];
        expect(url).toContain('/api/logout');
        expect(opts.method).toBe('POST');
    });
});

describe('fetchSubscription', () => {
    it('retourne le statut si ok, null sinon', async () => {
        global.fetch.mockResolvedValue({ ok: true, json: async () => ({ enabled: true, actif: true }) });
        expect(await fetchSubscription()).toMatchObject({ actif: true });

        global.fetch.mockResolvedValue({ ok: false });
        expect(await fetchSubscription()).toBeNull();
    });
});
