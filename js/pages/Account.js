import { supabase } from '../supabase.js';

export default {
    data: () => ({
        mode: 'login',
        email: '',
        password: '',
        displayName: '',
        gdUsername: '',
        busy: false,
        message: '',
        isError: false,
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell">
                <div class="submission-heading">
                    <p class="submission-kicker">ZCL MEMBER ACCOUNT</p>
                    <h1>{{ mode === 'signup' ? 'Create an account' : 'Welcome back' }}</h1>
                    <p>Sign in or create a free ZCL account to submit levels and completions.</p>
                </div>

                <div class="submission-tabs">
                    <button type="button" :class="{ active: mode === 'login' }" @click="setMode('login')">Log In</button>
                    <button type="button" :class="{ active: mode === 'signup' }" @click="setMode('signup')">Sign Up</button>
                </div>

                <form class="submission-form" @submit.prevent="submit">
                    <h2>{{ mode === 'signup' ? 'Create your ZCL account' : 'Log in to ZCL' }}</h2>
                    <p class="form-description">Your account lets you manage your profile and submit records or new challenges.</p>

                    <label v-if="mode === 'signup'">
                        Display Name
                        <input v-model.trim="displayName" type="text" maxlength="40" placeholder="Name shown on your profile" required />
                    </label>

                    <label v-if="mode === 'signup'">
                        Geometry Dash Username
                        <input v-model.trim="gdUsername" type="text" maxlength="40" placeholder="Your in-game username" required />
                    </label>

                    <label>
                        Email
                        <input v-model.trim="email" type="email" maxlength="254" autocomplete="email" required />
                    </label>

                    <label>
                        Password
                        <input v-model="password" type="password" :minlength="mode === 'signup' ? 8 : 1" autocomplete="current-password" required />
                        <small v-if="mode === 'signup'">Use at least 8 characters.</small>
                    </label>

                    <div v-if="message" class="submission-message" :class="{ error: isError }" role="status">{{ message }}</div>

                    <button class="submission-button" type="submit" :disabled="busy">
                        {{ busy ? 'Please wait...' : (mode === 'signup' ? 'Create Account' : 'Log In') }}
                    </button>
                </form>

                <p class="submission-footer">Creating an account is free. Your email address is not displayed on your public profile.</p>
            </section>
        </main>
    `,

    async mounted() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            if (data.session) this.$router.replace('/profile');
        } catch (error) {
            this.setMessage(error.message || 'Could not check your account session.', true);
        }
    },

    methods: {
        setMessage(message, isError = false) {
            this.message = message;
            this.isError = isError;
        },

        setMode(mode) {
            this.mode = mode;
            this.setMessage('');
        },

        async submit() {
            this.busy = true;
            this.setMessage('');
            try {
                if (this.mode === 'signup') {
                    if (this.password.length < 8) throw new Error('Your password must be at least 8 characters.');
                    const { data, error } = await supabase.auth.signUp({
                        email: this.email,
                        password: this.password,
                        options: {
                            emailRedirectTo: window.location.origin + window.location.pathname,
                            data: {
                                display_name: this.displayName,
                                gd_username: this.gdUsername,
                            },
                        },
                    });
                    if (error) throw error;

                    if (data.session) {
                        this.setMessage('Your account was created. Opening your profile...');
                        await this.$router.push('/profile');
                    } else {
                        this.password = '';
                        this.setMessage('Your account was created. Check your email for a confirmation link, then log in.');
                    }
                    return;
                }

                const { data, error } = await supabase.auth.signInWithPassword({
                    email: this.email,
                    password: this.password,
                });
                if (error) throw error;
                this.password = '';
                if (data.session) await this.$router.push('/profile');
            } catch (error) {
                this.setMessage(error.message || 'Could not complete account sign in.', true);
            } finally {
                this.busy = false;
            }
        },
    },
};
