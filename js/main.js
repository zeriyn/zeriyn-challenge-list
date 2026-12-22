import routes from './routes.js';
import { supabase } from './supabase.js';
import { fetchSiteSettings } from './content.js';

export const store = Vue.reactive({
    dark: localStorage.getItem('dark') === null
        ? true
        : JSON.parse(localStorage.getItem('dark')),
    session: null,
    user: null,
    authReady: false,
    discordUrl: '',
    toggleDark() {
        this.dark = !this.dark;
        localStorage.setItem('dark', JSON.stringify(this.dark));
    },
});

const app = Vue.createApp({
    data: () => ({ store }),
});
const router = VueRouter.createRouter({
    history: VueRouter.createWebHashHistory(),
    routes,
});

app.use(router);

app.mount('#app');

supabase.auth.getSession().then(({ data, error }) => {
    if (error) console.warn('Could not restore the member session.', error);
    store.session = data?.session || null;
    store.user = data?.session?.user || null;
    store.authReady = true;
});

supabase.auth.onAuthStateChange((_event, session) => {
    store.session = session || null;
    store.user = session?.user || null;
    store.authReady = true;
});

fetchSiteSettings().then((settings) => {
    store.discordUrl = settings.discord_url || '';
}).catch((error) => {
    console.warn('Could not load the site Discord link.', error);
});
