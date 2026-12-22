import { supabase } from '../supabase.js';

export default {
    data: () => ({
        loading: true,
        busy: false,
        busyId: null,
        session: null,
        isAdmin: false,
        email: '',
        password: '',
        activeTab: 'records',
        records: [],
        levels: [],
        message: '',
        isError: false,
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell admin-shell">
                <div class="submission-heading">
                    <p class="submission-kicker">ZCL STAFF</p>
                    <h1>Admin Dashboard</h1>
                    <p>Review record and level submissions.</p>
                </div>

                <div v-if="loading" class="admin-loading">Loading admin dashboard...</div>

                <form v-else-if="!session" class="submission-form admin-login" @submit.prevent="login">
                    <h2>Staff Login</h2>
                    <p class="form-description">Sign in with your ZCL administrator account.</p>
                    <label>
                        Email
                        <input v-model.trim="email" type="email" autocomplete="username" required />
                    </label>
                    <label>
                        Password
                        <input v-model="password" type="password" autocomplete="current-password" required />
                    </label>
                    <div v-if="message" class="submission-message" :class="{ error: isError }" role="status">{{ message }}</div>
                    <button class="submission-button" type="submit" :disabled="busy">{{ busy ? 'Signing in...' : 'Sign In' }}</button>
                </form>

                <div v-else-if="!isAdmin" class="submission-form">
                    <h2>Access Denied</h2>
                    <p>This account is not registered as a ZCL administrator.</p>
                    <div v-if="message" class="submission-message error">{{ message }}</div>
                    <button class="submission-button" type="button" @click="logout">Sign Out</button>
                </div>

                <section v-else class="admin-content">
                    <div class="admin-toolbar">
                        <div>
                            <h2>Pending Submissions</h2>
                            <p class="form-description">Signed in as {{ session.user.email }}</p>
                        </div>
                        <div class="admin-toolbar-actions">
                            <button class="submission-secondary-button" type="button" @click="refresh" :disabled="busy">Refresh</button>
                            <button class="submission-secondary-button" type="button" @click="logout">Sign Out</button>
                        </div>
                    </div>

                    <div class="submission-tabs">
                        <button type="button" :class="{ active: activeTab === 'records' }" @click="activeTab = 'records'">Records ({{ records.length }})</button>
                        <button type="button" :class="{ active: activeTab === 'levels' }" @click="activeTab = 'levels'">Levels ({{ levels.length }})</button>
                    </div>

                    <div v-if="message" class="submission-message" :class="{ error: isError }" role="status">{{ message }}</div>

                    <div v-if="activeTab === 'records'">
                        <p v-if="records.length === 0" class="admin-empty">There are no pending record submissions.</p>
                        <article v-for="item in records" :key="item.id" class="admin-submission-card">
                            <div class="admin-card-heading">
                                <h3>{{ item.username }} — {{ item.progress_percent }}%</h3>
                                <span class="admin-status">PENDING</span>
                            </div>
                            <dl class="admin-details">
                                <div><dt>Level</dt><dd>{{ item.level_name }}</dd></div>
                                <div><dt>Refresh Rate</dt><dd>{{ item.refresh_rate_hz }} Hz</dd></div>
                                <div><dt>Submitted</dt><dd>{{ formatDate(item.submitted_at) }}</dd></div>
                                <div v-if="item.notes"><dt>Notes</dt><dd>{{ item.notes }}</dd></div>
                            </dl>
                            <a class="admin-proof-link" :href="item.video_url" target="_blank" rel="noopener noreferrer">Open video proof</a>
                            <div class="admin-card-actions">
                                <button class="submission-button" type="button" @click="review('record_submissions', item, 'approved')" :disabled="busy">Approve</button>
                                <button class="submission-secondary-button" type="button" @click="review('record_submissions', item, 'rejected')" :disabled="busy">Reject</button>
                            </div>
                        </article>
                    </div>

                    <div v-else>
                        <p v-if="levels.length === 0" class="admin-empty">There are no pending level submissions.</p>
                        <article v-for="item in levels" :key="item.id" class="admin-submission-card">
                            <div class="admin-card-heading">
                                <h3>{{ item.level_name }}</h3>
                                <span class="admin-status">PENDING</span>
                            </div>
                            <dl class="admin-details">
                                <div><dt>Level ID</dt><dd>{{ item.level_id }}</dd></div>
                                <div><dt>Submitter</dt><dd>{{ item.submitter_username }}</dd></div>
                                <div><dt>Author</dt><dd>{{ item.author }}</dd></div>
                                <div><dt>Creators</dt><dd>{{ item.creators || 'Not provided' }}</dd></div>
                                <div><dt>Verifier</dt><dd>{{ item.verifier }}</dd></div>
                                <div><dt>Qualifying Percentage</dt><dd>{{ item.percent_to_qualify }}%</dd></div>
                                <div><dt>Password</dt><dd>{{ item.password || 'Free to copy' }}</dd></div>
                                <div><dt>Submitted</dt><dd>{{ formatDate(item.submitted_at) }}</dd></div>
                                <div v-if="item.notes"><dt>Notes</dt><dd>{{ item.notes }}</dd></div>
                            </dl>
                            <a class="admin-proof-link" :href="item.verification_url" target="_blank" rel="noopener noreferrer">Open verification video</a>
                            <div class="admin-card-actions">
                                <button class="submission-button" type="button" @click="review('level_submissions', item, 'approved')" :disabled="busy">Approve</button>
                                <button class="submission-secondary-button" type="button" @click="review('level_submissions', item, 'rejected')" :disabled="busy">Reject</button>
                            </div>
                        </article>
                    </div>
                </section>
            </section>
        </main>
    `,

    async mounted() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            this.session = data.session;
            if (this.session) await this.loadDashboard();
        } catch (error) {
            this.message = error.message || 'Could not load your session.';
            this.isError = true;
        } finally {
            this.loading = false;
        }
    },

    methods: {
        formatDate(value) {
            return value ? new Date(value).toLocaleString() : 'Unknown';
        },

        async login() {
            this.busy = true;
            this.message = '';
            this.isError = false;

            try {
                const { data, error } = await supabase.auth.signInWithPassword({
                    email: this.email,
                    password: this.password,
                });
                if (error) throw error;

                this.session = data.session;
                this.password = '';
                await this.loadDashboard();
            } catch (error) {
                this.message = error.message || 'Could not sign in.';
                this.isError = true;
            } finally {
                this.busy = false;
            }
        },

        async loadDashboard() {
            const { data, error } = await supabase.rpc('is_zcl_admin');
            if (error) throw error;

            this.isAdmin = data === true;
            if (!this.isAdmin) {
                this.message = 'This account does not have ZCL administrator permissions.';
                this.isError = true;
                return;
            }

            await this.refresh();
        },

        async refresh() {
            this.busy = true;
            this.message = '';
            this.isError = false;

            try {
                const [recordResult, levelResult] = await Promise.all([
                    supabase.from('record_submissions').select('*').eq('status', 'pending').order('submitted_at', { ascending: false }),
                    supabase.from('level_submissions').select('*').eq('status', 'pending').order('submitted_at', { ascending: false }),
                ]);

                if (recordResult.error) throw recordResult.error;
                if (levelResult.error) throw levelResult.error;

                this.records = recordResult.data || [];
                this.levels = levelResult.data || [];
            } catch (error) {
                this.message = error.message || 'Could not load pending submissions.';
                this.isError = true;
            } finally {
                this.busy = false;
            }
        },

        async review(table, item, status) {
            this.busy = true;
            this.busyId = item.id;
            this.message = '';
            this.isError = false;

            try {
                const { data, error: userError } = await supabase.auth.getUser();
                if (userError) throw userError;
                if (!data.user) throw new Error('Your session has expired. Please sign in again.');

                const { error } = await supabase
                    .from(table)
                    .update({
                        status,
                        reviewed_at: new Date().toISOString(),
                        reviewed_by: data.user.id,
                    })
                    .eq('id', item.id);

                if (error) throw error;

                if (table === 'record_submissions') {
                    this.records = this.records.filter((entry) => entry.id !== item.id);
                } else {
                    this.levels = this.levels.filter((entry) => entry.id !== item.id);
                }

                this.message = status === 'approved'
                    ? 'Submission approved.'
                    : 'Submission rejected.';
            } catch (error) {
                this.message = error.message || 'Could not review this submission.';
                this.isError = true;
            } finally {
                this.busy = false;
                this.busyId = null;
            }
        },

        async logout() {
            await supabase.auth.signOut();
            this.session = null;
            this.isAdmin = false;
            this.records = [];
            this.levels = [];
            this.message = '';
            this.isError = false;
        },
    },
};
