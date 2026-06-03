// 🌐 Configuration API centralisée
//    En dev (Vite) : http://localhost:5000 par défaut (backend séparé).
//    En build (serveur unifié) : chaîne vide → appels API same-origin (`/api/...`),
//    servis par le même process Node qui sert l'interface. Surchargeable via
//    VITE_API_URL pour un déploiement où l'API est sur un autre domaine.
export const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:5000' : '');

// 🍪 La session vit dans un cookie httpOnly servi par le backend (anti-XSS, recommandé HDS).
//    Toutes les requêtes doivent envoyer credentials: 'include' pour que le cookie suive.
//    Pendant la migration, on garde un fallback Bearer si un token traîne encore en localStorage.
export async function apiFetch(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = localStorage.getItem('token');
    if (token && !headers['Authorization']) headers['Authorization'] = `Bearer ${token}`;
    if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }
    return fetch(`${API_URL}${path}`, { credentials: 'include', ...options, headers });
}

// 👤 Retourne l'utilisateur courant si le cookie de session est valide, sinon null.
export async function fetchCurrentUser() {
    try {
        const res = await fetch(`${API_URL}/api/me`, { credentials: 'include' });
        return res.ok ? await res.json() : null;
    } catch {
        return null;
    }
}

// 🚪 Demande au backend d'effacer le cookie de session
export async function apiLogout() {
    try {
        await fetch(`${API_URL}/api/logout`, { method: 'POST', credentials: 'include' });
    } catch {
        /* logout best-effort, on continue le clean côté client de toute façon */
    }
}

// 💳 Statut d'abonnement du docteur connecté.
//    Retourne { enabled, actif, plan, status, expires_at } ou null si non joignable.
export async function fetchSubscription() {
    try {
        const res = await fetch(`${API_URL}/api/me/subscription`, { credentials: 'include' });
        return res.ok ? await res.json() : null;
    } catch {
        return null;
    }
}
