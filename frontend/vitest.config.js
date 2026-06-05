import { defineConfig } from 'vitest/config';

// 🧪 Config Vitest — tests unitaires des modules utilitaires frontend.
//    environment jsdom : nécessaire pour les tests de hook (useBarcodeScanner)
//    et pour localStorage (lib/api). globals: true → describe/it/expect globaux.
export default defineConfig({
    test: {
        environment: 'jsdom',
        globals: true,
        include: ['src/**/*.{test,spec}.{js,jsx}'],
    },
});
