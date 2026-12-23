
import { supabase } from '../supabase.js';
import { fetchList, fetchSiteSettings } from '../content.js';

async function uploadZclFile(file, folder) {
    if (!file) return null;
    if (file.size > 100 * 1024 * 1024) throw new Error('Evidence files must be 100 MB or smaller.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100) || 'evidence';
    const path = folder + '/' + Date.now() + '-' + safeName;
    const { data, error } = await supabase.storage.from('zcl-uploads').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw error;
    return supabase.storage.from('zcl-uploads').getPublicUrl(data.path).data.publicUrl;
}

async function uploadRawFootage(file, folder) {
    if (!file) throw new Error('Upload the required raw gameplay footage file.');
    if (file.type && !file.type.startsWith('video/')) throw new Error('Raw footage must be a video file.');
    if (file.size > 100 * 1024 * 1024) throw new Error('Raw footage must be 100 MB or smaller.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100) || 'raw-footage';
    const path = folder + '/' + Date.now() + '-' + safeName;
    const { data, error } = await supabase.storage.from('zcl-private-evidence').upload(path, file, { upsert: false, contentType: file.type || 'video/mp4' });
    if (error) throw error;
    return data.path;
}

function isHttpUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

export default {
    data: () => ({
        activeTab: 'record',
        authLoading: true,
        session: null,
        profile: null,
        levels: [],
        requirements: [],
        loadingLevels: true,
        busy: false,
        recordFile: null,
        levelFile: null,
        recordRawFile: null,
        levelRawFile: null,
        message: '',
        isError: false,

        record: {
            username: '',
            level_name: '',
            progress_percent: '',
            video_url: '',
            refresh_rate_hz: '',
            notes: '',
        },

        level: {
            submitter_username: '',
            level_name: '',
            level_id: '',
            author: '',
            creators: '',
            verifier: '',
            verification_url: '',
            percent_to_qualify: '',
            level_length: '',
            requested_placement: '',
            password: '',
            notes: '',
        },
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell">
                <div v-if="authLoading" class="admin-loading">Checking your account...</div>

                <div v-else-if="!session" class="submission-form">
                    <h2>A ZCL account is required</h2>
                    <p class="form-description">You need to log in or create a free account before submitting a level or completion.</p>
                    <router-link class="submission-button" to="/account">Log In / Sign Up</router-link>
                </div>

                <template v-else>
                <div class="submission-heading">
                    <h1>Submissions</h1>
                    <p>Submit your Geometry Dash records or suggest a new challenge for ZCL.</p>
                </div>

                <div v-if="requirements.length" class="submission-requirements">
                    <h2>Record Submission Requirements</h2>
                    <ul>
                        <li v-for="(requirement, index) in requirements" :key="index">{{ requirement }}</li>
                    </ul>
                </div>

                <div class="submission-tabs">
                    <button
                        type="button"
                        :class="{ active: activeTab === 'record' }"
                        @click="activeTab = 'record'; message = ''"
                    >
                        Submit a Record
                    </button>

                    <button
                        type="button"
                        :class="{ active: activeTab === 'level' }"
                        @click="activeTab = 'level'; message = ''"
                    >
                        Submit a Level
                    </button>
                </div>

                <!-- RECORD SUBMISSION -->
                <form
                    v-if="activeTab === 'record'"
                    class="submission-form"
                    @submit.prevent="submitRecord"
                >
                    <h2>Record Submission</h2>
                    <p class="form-description">
                        Submit evidence of your progress or completion.
                        All records are reviewed by ZCL staff.
                    </p>

                    <label>
                        Geometry Dash Username
                        <input
                            v-model.trim="record.username"
                            type="text"
                            maxlength="40"
                            placeholder="Your GD username"
                            required
                        />
                    </label>

                    <label>
                        Level
                        <select v-model="record.level_name" required>
                            <option value="" disabled>Select a level</option>
                            <option
                                v-for="name in levels"
                                :key="name"
                                :value="name"
                            >
                                {{ name }}
                            </option>
                        </select>
                        <small v-if="loadingLevels">Loading levels...</small>
                        <small v-else-if="levels.length === 0">
                            No levels could be loaded. Please try again later.
                        </small>
                    </label>

                    <div class="form-row">
                        <label>
                            Progress Percentage
                            <input
                                v-model="record.progress_percent"
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                placeholder="100"
                                required
                            />
                        </label>

                        <label>
                            Refresh Rate (Hz)
                            <input
                                v-model="record.refresh_rate_hz"
                                type="number"
                                min="1"
                                max="1000"
                                step="1"
                                placeholder="360"
                                required
                            />
                        </label>
                    </div>

                    <label>
                        Video Proof Link (optional)
                        <input v-model.trim="record.video_url" type="url" placeholder="Or upload a video file below" />
                        <small>Alternatively, upload your completion/progress video (max 100 MB).</small>
                        <input type="file" accept="video/*" @change="recordFile = $event.target.files[0] || null" />
                    </label>

                    <label>
                        Raw Gameplay Footage (required — visible to ZCL moderators only)
                        <input type="file" accept="video/*" @change="recordRawFile = $event.target.files[0] || null" required />
                        <small>Upload the unedited, original gameplay recording. Maximum 100 MB.</small>
                    </label>

                    <label>
                        Additional Notes
                        <textarea
                            v-model.trim="record.notes"
                            maxlength="2000"
                            rows="4"
                            placeholder="Anything staff should know..."
                        ></textarea>
                    </label>

                    <div
                        v-if="message"
                        class="submission-message"
                        :class="{ error: isError }"
                        role="status"
                    >
                        {{ message }}
                    </div>

                    <button
                        class="submission-button"
                        type="submit"
                        :disabled="busy || loadingLevels || levels.length === 0"
                    >
                        {{ busy ? 'Submitting...' : 'Submit Record' }}
                    </button>
                </form>

                <!-- LEVEL SUBMISSION -->
                <form
                    v-else
                    class="submission-form"
                    @submit.prevent="submitLevel"
                >
                    <h2>Level Submission</h2>
                    <p class="form-description">
                        Suggest a new Geometry Dash challenge for the ZCL list.
                        Staff will review your suggestion before it is added.
                    </p>

                    <label>
                        Your Geometry Dash Username
                        <input
                            v-model.trim="level.submitter_username"
                            type="text"
                            maxlength="40"
                            placeholder="Your GD username"
                            required
                        />
                    </label>

                    <div class="form-row">
                        <label>
                            Level Name
                            <input
                                v-model.trim="level.level_name"
                                type="text"
                                maxlength="100"
                                placeholder="Challenge name"
                                required
                            />
                        </label>

                        <label>
                            Level ID
                            <input
                                v-model.trim="level.level_id"
                                type="text"
                                inputmode="numeric"
                                pattern="[0-9]+"
                                maxlength="20"
                                placeholder="12345678"
                                required
                            />
                        </label>
                    </div>

                    <label>
                        Level Author / Uploader
                        <input
                            v-model.trim="level.author"
                            type="text"
                            maxlength="100"
                            placeholder="Level uploader"
                            required
                        />
                    </label>

                    <label>
                        Creators
                        <input
                            v-model.trim="level.creators"
                            type="text"
                            maxlength="300"
                            placeholder="Separate multiple creators with commas"
                        />
                    </label>

                    <label>
                        Verifier
                        <input
                            v-model.trim="level.verifier"
                            type="text"
                            maxlength="100"
                            placeholder="Verifier username"
                            required
                        />
                    </label>

                    <label>
                        Verification Video Link (optional)
                        <input v-model.trim="level.verification_url" type="url" placeholder="Or upload a verification video below" />
                        <small>Alternatively, upload the verification video file (max 100 MB).</small>
                        <input type="file" accept="video/*" @change="levelFile = $event.target.files[0] || null" />
                    </label>

                    <label>
                        Raw Gameplay Footage (required — visible to ZCL moderators only)
                        <input type="file" accept="video/*" @change="levelRawFile = $event.target.files[0] || null" required />
                        <small>Upload the unedited, original gameplay recording. Maximum 1 GB.</small>
                    </label>

                    <label>
                        Level Length
                        <input v-model.trim="level.level_length" type="text" maxlength="50" placeholder="e.g. 28 seconds or 2m:45s" required />
                    </label>

                    <label>
                        Requested List Placement
                        <input
                            v-model="level.requested_placement"
                            type="number"
                            min="1"
                            step="1"
                            placeholder="e.g. 25"
                            required
                        />
                        <small>Choose the position you think this level should have. Staff may change it.</small>
                    </label>

                    <label>
                        Percentage Required to Qualify
                        <input
                            v-model="level.percent_to_qualify"
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            placeholder="50"
                            required
                        />
                    </label>

                    <label>
                        Copy Password
                        <input
                            v-model.trim="level.password"
                            type="text"
                            maxlength="100"
                            placeholder="Leave empty if free to copy"
                        />
                    </label>

                    <label>
                        Additional Notes
                        <textarea
                            v-model.trim="level.notes"
                            maxlength="2000"
                            rows="4"
                            placeholder="Other information for ZCL staff..."
                        ></textarea>
                    </label>

                    <div
                        v-if="message"
                        class="submission-message"
                        :class="{ error: isError }"
                        role="status"
                    >
                        {{ message }}
                    </div>

                    <button
                        class="submission-button"
                        type="submit"
                        :disabled="busy"
                    >
                        {{ busy ? 'Submitting...' : 'Submit Level' }}
                    </button>
                </form>

                <p class="submission-footer">
                    Submissions are not automatically accepted.
                    ZCL staff must review and approve them first.
                </p>
                </template>
            </section>
        </main>
    `,

    async mounted() {
        try {
            const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
            if (sessionError) throw sessionError;
            this.session = sessionData.session;

            if (!this.session) return;

            const { data: profile, error: profileError } = await supabase
                .from('zcl_profiles')
                .select('gd_username')
                .eq('id', this.session.user.id)
                .maybeSingle();
            if (profileError) throw profileError;
            this.profile = profile || null;
            if (profile?.gd_username) {
                this.record.username = profile.gd_username;
                this.level.submitter_username = profile.gd_username;
            }

            const [result, settings] = await Promise.all([fetchList(), fetchSiteSettings()]);
            this.levels = (result || []).map(([level]) => level?.name).filter(Boolean);
            this.requirements = settings.requirements || [];
        } catch (error) {
            console.error('Could not load submission requirements:', error);
            this.message = error.message || 'Could not load submission information.';
            this.isError = true;
        } finally {
            this.authLoading = false;
            this.loadingLevels = false;
        }
    },

    methods: {
        async submitRecord() {
            if (!this.recordFile && !isHttpUrl(this.record.video_url)) {
                this.message = 'Please enter a valid HTTP or HTTPS video link, or upload a video file.';
                this.isError = true;
                return;
            }
            if (!this.recordRawFile) {
                this.message = 'Raw gameplay footage is required.';
                this.isError = true;
                return;
            }

            const progress = Number(this.record.progress_percent);
            const hz = Number(this.record.refresh_rate_hz);

            if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
                this.message = 'Progress must be between 0 and 100.';
                this.isError = true;
                return;
            }

            if (!Number.isInteger(hz) || hz < 1 || hz > 1000) {
                this.message = 'Refresh rate must be between 1 and 1000 Hz.';
                this.isError = true;
                return;
            }

            this.busy = true;
            this.message = '';

            try {
                const { data: authData, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                if (!authData.user) throw new Error('Please log in to submit a record.');
                const banCheck = await supabase.rpc('zcl_is_account_banned', { p_user_id: authData.user.id });
                if (banCheck.error) throw banCheck.error;
                if (banCheck.data === true) throw new Error('Your ZCL account is banned from submitting.');
                const proofUrl = this.recordFile ? await uploadZclFile(this.recordFile, 'submissions/records/' + authData.user.id) : (this.record.video_url || null);
                const rawFootagePath = await uploadRawFootage(this.recordRawFile, 'records/' + authData.user.id);

                const { error } = await supabase
                    .from('record_submissions')
                    .insert({
                        user_id: authData.user.id,
                        username: this.record.username,
                        level_name: this.record.level_name,
                        progress_percent: progress,
                        video_url: proofUrl,
                        raw_footage_path: rawFootagePath,
                        refresh_rate_hz: hz,
                        notes: this.record.notes || null,
                    });

                if (error) throw error;

                this.message = 'Record submitted successfully! It is now waiting for staff review.';
                this.isError = false;

                this.recordFile = null;
                this.recordRawFile = null;
                this.record = {
                    username: '',
                    level_name: '',
                    progress_percent: '',
                    video_url: '',
                    refresh_rate_hz: '',
                    notes: '',
                };
            } catch (error) {
                console.error('Record submission failed:', error);
                this.message = error.message || 'Could not submit your record. Please try again.';
                this.isError = true;
            } finally {
                this.busy = false;
            }
        },

        async submitLevel() {
            if (!this.levelFile && !isHttpUrl(this.level.verification_url)) {
                this.message = 'Please enter a valid HTTP or HTTPS verification link, or upload a verification video.';
                this.isError = true;
                return;
            }
            if (!this.levelRawFile) {
                this.message = 'Raw gameplay footage is required.';
                this.isError = true;
                return;
            }

            const qualify = Number(this.level.percent_to_qualify);
            const requestedPlacement = Number(this.level.requested_placement);
            if (!String(this.level.level_length || '').trim()) {
                this.message = 'Please enter the level length.';
                this.isError = true;
                return;
            }

            if (!Number.isInteger(requestedPlacement) || requestedPlacement < 1) {
                this.message = 'Requested placement must be a whole number of 1 or higher.';
                this.isError = true;
                return;
            }

            if (!Number.isFinite(qualify) || qualify < 0 || qualify > 100) {
                this.message = 'The qualifying percentage must be between 0 and 100.';
                this.isError = true;
                return;
            }

            this.busy = true;
            this.message = '';

            try {
                const { data: authData, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                if (!authData.user) throw new Error('Please log in to submit a level.');
                const banCheck = await supabase.rpc('zcl_is_account_banned', { p_user_id: authData.user.id });
                if (banCheck.error) throw banCheck.error;
                if (banCheck.data === true) throw new Error('Your ZCL account is banned from submitting.');
                const verificationUrl = this.levelFile ? await uploadZclFile(this.levelFile, 'submissions/levels/' + authData.user.id) : (this.level.verification_url || null);
                const rawFootagePath = await uploadRawFootage(this.levelRawFile, 'levels/' + authData.user.id);

                const { error } = await supabase
                    .from('level_submissions')
                    .insert({
                        user_id: authData.user.id,
                        submitter_username: this.level.submitter_username,
                        level_name: this.level.level_name,
                        level_id: this.level.level_id,
                        author: this.level.author,
                        creators: this.level.creators || null,
                        verifier: this.level.verifier,
                        verification_url: verificationUrl,
                        raw_footage_path: rawFootagePath,
                        percent_to_qualify: qualify,
                        level_length: this.level.level_length.trim(),
                        requested_placement: requestedPlacement,
                        password: this.level.password || null,
                        notes: this.level.notes || null,
                    });

                if (error) throw error;

                this.message = 'Level submitted successfully! It is now waiting for staff review.';
                this.isError = false;

                this.levelFile = null;
                this.levelRawFile = null;
                this.level = {
                    submitter_username: '',
                    level_name: '',
                    level_id: '',
                    author: '',
                    creators: '',
                    verifier: '',
                    verification_url: '',
                    percent_to_qualify: '',
                    level_length: '',
                    requested_placement: '',
                    password: '',
                    notes: '',
                };
            } catch (error) {
                console.error('Level submission failed:', error);
                this.message = error.message || 'Could not submit your level. Please try again.';
                this.isError = true;
            } finally {
                this.busy = false;
            }
        },
    },
};
