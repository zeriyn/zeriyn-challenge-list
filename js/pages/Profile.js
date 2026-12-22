import { supabase } from '../supabase.js';

function validHttpUrl(value) {
    if (!value) return true;
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

export default {
    data: () => ({
        loading: true,
        busy: false,
        user: null,
        profile: {
            display_name: '',
            gd_username: '',
            bio: '',
            avatar_url: '',
        },
        message: '',
        isError: false,
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell">
                <div class="submission-heading">
                    <p class="submission-kicker">ZCL MEMBER ACCOUNT</p>
                    <h1>Your Profile</h1>
                    <p>Update the information associated with your ZCL account.</p>
                </div>

                <div v-if="loading" class="submission-form"><p>Loading your profile...</p></div>

                <div v-else-if="!user" class="submission-form">
                    <h2>Log in required</h2>
                    <p class="form-description">Sign in or create an account to manage your profile.</p>
                    <router-link class="submission-button" to="/account">Go to Log In / Sign Up</router-link>
                </div>

                <form v-else class="submission-form" @submit.prevent="saveProfile">
                    <h2>Profile Details</h2>
                    <p class="form-description">Account email: {{ user.email }}</p>

                    <div v-if="profile.avatar_url" class="profile-avatar-preview">
                        <img :src="profile.avatar_url" alt="Your profile avatar" />
                    </div>

                    <label>
                        Display Name
                        <input v-model.trim="profile.display_name" type="text" maxlength="40" required />
                    </label>

                    <label>
                        Geometry Dash Username
                        <input v-model.trim="profile.gd_username" type="text" maxlength="40" />
                    </label>

                    <label>
                        Profile Picture URL
                        <input v-model.trim="profile.avatar_url" type="url" maxlength="500" placeholder="https://..." />
                        <small>Paste a direct image link. Leave blank to use no profile picture.</small>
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
                </form>
            </section>
        </main>
    `,

    async mounted() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            this.user = data.session?.user || null;
            if (!this.user) return;

            const { data: profile, error: profileError } = await supabase
                .from('zcl_profiles')
                .select('display_name, gd_username, bio, avatar_url')
                .eq('id', this.user.id)
                .maybeSingle();
            if (profileError) throw profileError;

            this.profile = {
                display_name: profile?.display_name || this.user.user_metadata?.display_name || '',
                gd_username: profile?.gd_username || this.user.user_metadata?.gd_username || '',
                bio: profile?.bio || '',
                avatar_url: profile?.avatar_url || '',
            };
        } catch (error) {
            this.setMessage(error.message || 'Could not load your profile.', true);
        } finally {
            this.loading = false;
        }
    },

    methods: {
        setMessage(message, isError = false) {
            this.message = message;
            this.isError = isError;
        },

        async saveProfile() {
            if (!this.profile.display_name) {
                this.setMessage('Enter a display name.', true);
                return;
            }
            if (!validHttpUrl(this.profile.avatar_url)) {
                this.setMessage('Profile picture URL must be a valid HTTP or HTTPS link.', true);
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
                    avatar_url: this.profile.avatar_url || null,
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
