import { supabase } from '../supabase.js';
import { fetchSiteSettings } from '../content.js';
import ModeratorName from '../components/ModeratorName.js';

export default {
    components: { ModeratorName },
    data: () => ({
        loading: true,
        busy: false,
        user: null,
        publicView: false,
        notFound: false,
        publicUsername: '',
        profile: { display_name: '', gd_username: '', bio: '' },
        message: '',
        isError: false,
        notifications: [],
        moderators: [],
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell">
                <div class="submission-heading">
                    <p class="submission-kicker">ZCL MEMBER</p>
                    <h1>{{ publicView ? (profile.display_name || publicUsername) : 'Your Profile' }}</h1>
                    <p v-if="publicView">Community profile</p>
                    <p v-else>Update the information associated with your ZCL account.</p>
                </div>

                <div v-if="loading" class="submission-form"><p>Loading profile...</p></div>

                <div v-else-if="publicView && notFound" class="submission-form">
                    <h2>Profile not found</h2>
                    <p class="form-description">There isn't a public ZCL profile for "{{ publicUsername }}".</p>
                    <router-link class="submission-button" to="/">Back to List</router-link>
                </div>

                <section v-else-if="publicView" class="submission-form public-profile">
                    <p class="profile-username">@<ModeratorName :name="profile.gd_username" :moderators="moderators" /></p>
                    <h2>About</h2>
                    <p class="profile-bio">{{ profile.bio || 'This member has not added a bio yet.' }}</p>
                    <p class="profile-display-name">ZCL Member: {{ profile.display_name || profile.gd_username }}</p>
                    <router-link v-if="user && user.user_metadata?.gd_username === profile.gd_username" class="submission-secondary-button" to="/profile">Edit My Profile</router-link>
                </section>

                <div v-else-if="!user" class="submission-form">
                    <h2>Log in required</h2>
                    <p class="form-description">Sign in or create an account to manage your profile.</p>
                    <router-link class="submission-button" to="/account">Go to Log In / Sign Up</router-link>
                </div>

                <form v-else class="submission-form" @submit.prevent="saveProfile">
                    <h2>Profile Details</h2>
                    <p class="form-description">Account email: {{ user.email }}</p>

                    <label>
                        Display Name
                        <input v-model.trim="profile.display_name" type="text" maxlength="40" required />
                    </label>

                    <label>
                        Geometry Dash Username
                        <input v-model.trim="profile.gd_username" type="text" maxlength="40" />
                    </label>

                    <label>
                        About You
                        <textarea v-model.trim="profile.bio" maxlength="300" rows="5" placeholder="Tell the ZCL community a little about yourself."></textarea>
                    </label>

                    <div v-if="message" class="submission-message" :class="{ error: isError }" role="status">{{ message }}</div>

                    <div class="admin-card-actions">
                        <button class="submission-button" type="submit" :disabled="busy">{{ busy ? 'Saving...' : 'Save Profile' }}</button>
                        <button class="submission-secondary-button" type="button" @click="logout" :disabled="busy">Log Out</button>
                    </div>
                    <p v-if="profile.gd_username" class="submission-footer">
                        Your public profile: <a :href="windowlessProfileUrl">{{ windowlessProfileUrl }}</a>
                    </p>
                </form>

                <section v-if="!publicView && user" class="submission-form profile-notifications">
                    <div class="admin-section-heading">
                        <div>
                            <h2>Notifications</h2>
                            <p class="form-description">{{ unreadNotificationCount }} unread</p>
                        </div>
                        <button v-if="hasUnreadNotifications" class="submission-secondary-button" type="button" @click="markAllNotificationsRead">Mark all read</button>
                    </div>
                    <p v-if="!notifications.length" class="admin-empty">You don't have any notifications yet.</p>
                    <article v-for="item in notifications" :key="item.id" class="admin-submission-card">
                        <div class="admin-card-heading">
                            <h3>{{ item.title }}</h3>
                            <span v-if="!item.read_at" class="admin-status">NEW</span>
                        </div>
                        <p>{{ item.message }}</p>
                        <small>{{ new Date(item.created_at).toLocaleString() }}</small>
                        <button v-if="!item.read_at" class="submission-secondary-button" type="button" @click="markNotificationRead(item)">Mark as read</button>
                    </article>
                </section>
            </section>
        </main>
    `,

    computed: {
        windowlessProfileUrl() {
            return '#/profile/' + encodeURIComponent(this.profile.gd_username);
        },
        unreadNotificationCount() {
            return this.notifications.filter((item) => !item.read_at).length;
        },
        hasUnreadNotifications() {
            return this.notifications.some((item) => !item.read_at);
        },
    },

    watch: {
        '$route.params.username'() {
            this.loadPage();
        },
    },

    async mounted() {
        await this.loadPage();
    },

    methods: {
        setMessage(message, isError = false) {
            this.message = message;
            this.isError = isError;
        },

        async loadPage() {
            this.loading = true;
            this.message = '';
            this.publicUsername = String(this.$route.params.username || '');
            this.publicView = Boolean(this.publicUsername);
            this.notFound = false;

            try {
                const { data, error } = await supabase.auth.getSession();
                if (error) throw error;
                this.user = data.session?.user || null;
                const siteSettings = await fetchSiteSettings();
                this.moderators = siteSettings.editors || [];

                if (this.publicView) {
                    const { data: publicProfile, error: publicError } = await supabase
                        .from('zcl_profiles')
                        .select('display_name, gd_username, bio')
                        .eq('gd_username', this.publicUsername)
                        .limit(1)
                        .maybeSingle();
                    if (publicError) throw publicError;
                    if (!publicProfile) {
                        this.notFound = true;
                    } else {
                        this.profile = {
                            display_name: publicProfile.display_name || '',
                            gd_username: publicProfile.gd_username || '',
                            bio: publicProfile.bio || '',
                        };
                    }
                    return;
                }

                if (!this.user) return;

                const { data: ownProfile, error: profileError } = await supabase
                    .from('zcl_profiles')
                    .select('display_name, gd_username, bio')
                    .eq('id', this.user.id)
                    .maybeSingle();
                if (profileError) throw profileError;

                this.profile = {
                    display_name: ownProfile?.display_name || this.user.user_metadata?.display_name || '',
                    gd_username: ownProfile?.gd_username || this.user.user_metadata?.gd_username || '',
                    bio: ownProfile?.bio || '',
                };
                const { data: notifications, error: notificationsError } = await supabase
                    .from('zcl_notifications')
                    .select('*')
                    .eq('user_id', this.user.id)
                    .order('created_at', { ascending: false })
                    .limit(30);
                if (notificationsError) throw notificationsError;
                this.notifications = notifications || [];
            } catch (error) {
                this.setMessage(error.message || 'Could not load your profile.', true);
            } finally {
                this.loading = false;
            }
        },

        async markNotificationRead(item) {
            try {
                const { error } = await supabase.from('zcl_notifications')
                    .update({ read_at: new Date().toISOString() })
                    .eq('id', item.id)
                    .eq('user_id', this.user.id);
                if (error) throw error;
                item.read_at = new Date().toISOString();
            } catch (error) {
                this.setMessage(error.message || 'Could not update notification.', true);
            }
        },

        async markAllNotificationsRead() {
            try {
                const now = new Date().toISOString();
                const { error } = await supabase.from('zcl_notifications')
                    .update({ read_at: now })
                    .eq('user_id', this.user.id)
                    .is('read_at', null);
                if (error) throw error;
                this.notifications.forEach((item) => { if (!item.read_at) item.read_at = now; });
            } catch (error) {
                this.setMessage(error.message || 'Could not update notifications.', true);
            }
        },

        async saveProfile() {
            if (!this.profile.display_name) {
                this.setMessage('Enter a display name.', true);
                return;
            }

            this.busy = true;
            this.setMessage('');
            try {
                const { error } = await supabase.from('zcl_profiles').upsert({
                    id: this.user.id,
                    display_name: this.profile.display_name,
                    gd_username: this.profile.gd_username || '',
                    bio: this.profile.bio || '',
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'id' });
                if (error) throw error;
                this.setMessage('Your profile has been saved.');
            } catch (error) {
                this.setMessage(error.message || 'Could not save your profile.', true);
            } finally {
                this.busy = false;
            }
        },

        async logout() {
            const { error } = await supabase.auth.signOut();
            if (error) {
                this.setMessage(error.message || 'Could not log out.', true);
                return;
            }
            await this.$router.push('/account');
        },
    },
};
