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
    unreadNotifications: 0,
    async refreshNotifications() {
        if (!this.user) { this.unreadNotifications = 0; return; }
        const { count, error } = await supabase.from('zcl_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', this.user.id)
            .is('read_at', null);
        if (error) {
            console.warn('Could not load notification count.', error);
            return;
        }
        this.unreadNotifications = count || 0;
    },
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
    store.refreshNotifications();
});

supabase.auth.onAuthStateChange((_event, session) => {
    store.session = session || null;
    store.user = session?.user || null;
    store.authReady = true;
    store.refreshNotifications();
});

let notificationChannel = null;
function watchNotifications(user) {
    if (notificationChannel) supabase.removeChannel(notificationChannel);
    notificationChannel = null;
    if (!user) { store.unreadNotifications = 0; return; }
    notificationChannel = supabase.channel('zcl-notifications-' + user.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'zcl_notifications', filter: 'user_id=eq.' + user.id }, () => store.refreshNotifications())
        .subscribe();
    store.refreshNotifications();
}

supabase.auth.onAuthStateChange((_event, session) => watchNotifications(session?.user || null));

// Keep the header badge current even when realtime delivery is unavailable.
setInterval(() => store.refreshNotifications(), 30000);

fetchSiteSettings().then((settings) => {
    store.discordUrl = settings.discord_url || '';
}).catch((error) => {
    console.warn('Could not load the site Discord link.', error);
});
