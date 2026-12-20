// Deliberately does not cache app data or API responses. Authentication and
// user records continue to use the existing online Supabase session flow.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
