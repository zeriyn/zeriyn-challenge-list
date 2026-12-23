import { supabase } from '../supabase.js';
import { fetchStaticList, fetchSiteSettings } from '../content.js';

async function listZclStorageFiles(bucketName, folder) {
    const storage = supabase.storage.from(bucketName);
    const paths = [];
    async function walk(currentPath) {
        let offset = 0;
        while (true) {
            const { data, error } = await storage.list(currentPath, { limit: 100, offset });
            if (error) throw error;
            const items = data || [];
            for (const item of items) {
                const childPath = currentPath ? currentPath + '/' + item.name : item.name;
                if (item.id == null && !item.metadata) await walk(childPath);
                else paths.push(childPath);
            }
            if (items.length < 100) break;
            offset += items.length;
        }
    }
    await walk(folder);
    return paths;
}

async function deleteMemberStorageFiles(userId) {
    const privatePaths = [];
    for (const folder of ['records/' + userId, 'levels/' + userId]) {
        privatePaths.push(...await listZclStorageFiles('zcl-private-evidence', folder));
    }
    const uploadPaths = [];
    const { data: types, error } = await supabase.storage.from('zcl-uploads').list('submissions', { limit: 100 });
    if (error) throw error;
    for (const type of (types || []).filter(item => item.id == null && !item.metadata)) {
        uploadPaths.push(...await listZclStorageFiles('zcl-uploads', 'submissions/' + type.name + '/' + userId));
    }
    for (const [bucket, paths] of [['zcl-private-evidence', privatePaths], ['zcl-uploads', uploadPaths]]) {
        for (let i = 0; i < paths.length; i += 100) {
            const { error: removeError } = await supabase.storage.from(bucket).remove(paths.slice(i, i + 100));
            if (removeError) throw removeError;
        }
    }
}

async function uploadZclFile(file, folder) {
    if (!file) return null;
    if (file.size > 100 * 1024 * 1024) throw new Error('Evidence files must be 100 MB or smaller.');
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100) || 'upload';
    const path = folder + '/' + Date.now() + '-' + safeName;
    const { data, error } = await supabase.storage.from('zcl-uploads').upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (error) throw error;
    return supabase.storage.from('zcl-uploads').getPublicUrl(data.path).data.publicUrl;
}

const emptyLevel = () => ({
    id: null, rank: 1, name: '', level_id: '', author: '', creators: '',
    verifier: '', verification_url: '', thumbnail_url: '', quote: '', level_length: '', object_count: '', difficulty: '', version: '', song: '',
    percent_to_qualify: 100, password: '', is_legacy: false,
});

const emptyRecord = () => ({
    id: null, source: 'staff_record', username: '', level_id: '',
    level_name: '', progress_percent: 100, video_url: '',
    refresh_rate_hz: 360, mobile: false,
});

export default {
    data: () => ({
        loading: true,
        busy: false,
        session: null,
        isAdmin: false,
        isOwner: false,
        staffMembers: [],
        staffSearch: '',
        email: '',
        password: '',
        activeTab: 'submissions',
        submissionTab: 'records',
        pendingRecords: [],
        pendingLevels: [],
        levelReviews: [],
        levels: [],
        listImported: false,
        levelDraft: emptyLevel(),
        verificationFile: null,
        thumbnailFile: null,
        recordFile: null,
        editingLevel: false,
        records: [],
        recordDraft: emptyRecord(),
        editingRecord: false,
        editorsText: '',
        requirementsText: '',
        discordUrl: '',
        bans: [],
        accountBans: [],
        accountMembers: [],
        auditLogs: [],
        selectedBanUserId: '',
        banAccountReason: '',
        banDraft: { username: '', reason: '' },
        message: '',
        isError: false,
    }),

    template: `
        <main class="page-submissions">
            <section class="submission-shell admin-shell">
                <div class="submission-heading">
                    <p class="submission-kicker">ZCL STAFF</p>
                    <h1>Staff Control Panel</h1>
                    <p>Manage the list, player records, submissions, staff display, and bans.</p>
                </div>

                <div v-if="loading" class="admin-loading">Loading staff panel...</div>

                <form v-else-if="!session" class="submission-form admin-login" @submit.prevent="login">
                    <h2>Staff Login</h2>
                    <p class="form-description">Sign in with your ZCL staff account.</p>
                    <label>Email<input v-model.trim="email" type="email" autocomplete="username" required /></label>
                    <label>Password<input v-model="password" type="password" autocomplete="current-password" required /></label>
                    <div v-if="message" class="submission-message" :class="{ error: isError }">{{ message }}</div>
                    <button class="submission-button" type="submit" :disabled="busy">{{ busy ? 'Signing in...' : 'Sign In' }}</button>
                </form>

                <div v-else-if="!isAdmin" class="submission-form">
                    <h2>Access Denied</h2>
                    <p>This account is not registered as ZCL staff.</p>
                    <button class="submission-button" type="button" @click="logout">Sign Out</button>
                </div>

                <section v-else class="admin-content">
                    <div class="admin-toolbar">
                        <div>
                            <h2>Management</h2>
                            <p class="form-description">Signed in as {{ session.user.email }}</p>
                        </div>
                        <div class="admin-toolbar-actions">
                            <button class="submission-secondary-button" type="button" @click="refresh" :disabled="busy">Refresh</button>
                            <button class="submission-secondary-button" type="button" @click="logout">Sign Out</button>
                        </div>
                    </div>

                    <nav class="admin-main-tabs">
                        <button v-for="tab in tabs" :key="tab.id" type="button"
                            :class="{ active: activeTab === tab.id }" @click="openTab(tab.id)">
                            {{ tab.label }}
                        </button>
                    </nav>

                    <div v-if="message" class="submission-message" :class="{ error: isError }" role="status">{{ message }}</div>

                    <section v-if="activeTab === 'submissions'">
                        <div class="submission-tabs">
                            <button type="button" :class="{ active: submissionTab === 'records' }" @click="submissionTab = 'records'">
                                Record Submissions ({{ pendingRecords.length }})
                            </button>
                            <button type="button" :class="{ active: submissionTab === 'levels' }" @click="submissionTab = 'levels'">
                                Level Submissions ({{ pendingLevels.length }})
                            </button>
                        </div>

                        <template v-if="submissionTab === 'records'">
                            <p v-if="!pendingRecords.length" class="admin-empty">There are no pending record submissions.</p>
                            <article v-for="item in pendingRecords" :key="item.id" class="admin-submission-card">
                                <div class="admin-card-heading"><h3>{{ item.username }} — {{ item.progress_percent }}%</h3><span class="admin-status">PENDING</span></div>
                                <dl class="admin-details">
                                    <div><dt>Level</dt><dd>{{ item.level_name }}</dd></div>
                                    <div><dt>Refresh Rate</dt><dd>{{ item.refresh_rate_hz }} Hz</dd></div>
                                    <div><dt>Submitted</dt><dd>{{ formatDate(item.submitted_at) }}</dd></div>
                                    <div v-if="item.notes"><dt>Notes</dt><dd>{{ item.notes }}</dd></div>
                                </dl>
                                <a class="admin-proof-link" :href="item.video_url" target="_blank" rel="noopener noreferrer">Open video proof</a>
                                <a v-if="item.raw_footage_url" class="admin-proof-link" :href="item.raw_footage_url" target="_blank" rel="noopener noreferrer">View private raw footage (moderators only)</a>
                                <div class="admin-card-actions">
                                    <button class="submission-button" type="button" @click="review('record_submissions', item, 'approved')" :disabled="busy">Approve</button>
                                    <button class="submission-secondary-button" type="button" @click="review('record_submissions', item, 'rejected')" :disabled="busy">Reject</button>
                                </div>
                            </article>
                        </template>

                        <template v-else>
                            <p class="form-description">Every level needs 3 of 3 moderator approvals. Its final placement is the rounded average of all three moderators' placement opinions.</p>
                            <p v-if="!pendingLevels.length" class="admin-empty">There are no pending level submissions.</p>
                            <article v-for="item in pendingLevels" :key="item.id" class="admin-submission-card">
                                <div class="admin-card-heading"><h3>{{ item.level_name }}</h3><span class="admin-status">PENDING</span></div>
                                <dl class="admin-details">
                                    <div><dt>Level ID</dt><dd>{{ item.level_id }}</dd></div>
                                    <div><dt>Submitter</dt><dd>{{ item.submitter_username }}</dd></div>
                                    <div><dt>Author</dt><dd>{{ item.author }}</dd></div>
                                    <div><dt>Creators</dt><dd>{{ item.creators || 'Not provided' }}</dd></div>
                                    <div><dt>Verifier</dt><dd>{{ item.verifier }}</dd></div>
                                    <div><dt>Qualifying Percentage</dt><dd>{{ item.percent_to_qualify }}%</dd></div>
                                    <div><dt>Level Length</dt><dd>{{ item.level_length || 'Not provided' }}</dd></div>
                                    <div><dt>Requested Placement</dt><dd>{{ item.requested_placement || 'Not specified' }}</dd></div>
                                    <label class="admin-placement-field">
                                        Your placement opinion
                                        <input v-model.number="item.approval_placement" type="number" min="1" step="1" required />
                                    </label>
                                    <div><dt>Password</dt><dd>{{ item.password || 'Free to copy' }}</dd></div>
                                    <div><dt>Submitted</dt><dd>{{ formatDate(item.submitted_at) }}</dd></div>
                                </dl>
                                <a v-if="item.verification_url" class="admin-proof-link" :href="item.verification_url" target="_blank" rel="noopener noreferrer">Open verification video</a>
                                <a v-if="item.raw_footage_url" class="admin-proof-link" :href="item.raw_footage_url" target="_blank" rel="noopener noreferrer">View private raw footage (moderators only)</a>
                                <div class="admin-vote-summary">
                                    Moderator votes: {{ reviewsFor(item).length }}/3
                                    <p v-for="vote in reviewsFor(item)" :key="vote.id">
                                        {{ vote.decision === 'approved' ? 'Approved' : 'Rejected' }}<span v-if="vote.placement"> — placement #{{ vote.placement }}</span>
                                    </p>
                                </div>
                                <div class="admin-card-actions">
                                    <button class="submission-button" type="button" @click="castLevelReview(item, 'approved')" :disabled="busy">Submit approval</button>
                                    <button class="submission-secondary-button" type="button" @click="castLevelReview(item, 'rejected')" :disabled="busy">Reject</button>
                                </div>
                            </article>
                        </template>
                    </section>

                    <section v-else-if="activeTab === 'list'" class="admin-section">
                        <div class="admin-section-heading">
                            <div><h2>List Editor</h2><p class="form-description">Add levels, edit their information, change their order, or remove them from the public list.</p></div>
                            <button v-if="!listImported" class="submission-button" type="button" @click="importCurrentList" :disabled="busy">Import Current List</button>
                        </div>
                        <p v-if="!listImported" class="admin-notice">The public list is still using the bundled template data. Import it once to enable database editing. This does not delete the existing list.</p>

                        <form class="admin-editor-form" @submit.prevent="saveLevel">
                            <h3>{{ editingLevel ? 'Edit Level' : 'Add a Level' }}</h3>
                            <div class="admin-form-grid">
                                <label>Level Name<input v-model.trim="levelDraft.name" maxlength="120" required /></label>
                                <label>Geometry Dash Level ID<input v-model.trim="levelDraft.level_id" maxlength="30" required /></label>
                                <label>Author / Uploader<input v-model.trim="levelDraft.author" maxlength="100" /></label>
                                <label>Creators (comma separated)<input v-model.trim="levelDraft.creators" placeholder="Creator 1, Creator 2" /></label>
                                <label>Verifier<input v-model.trim="levelDraft.verifier" maxlength="100" /></label>
                                <label v-if="!editingLevel">Placement<input v-model.number="levelDraft.rank" type="number" min="1" :max="levels.length + 1" step="1" required /><small>Choose where this level should appear in the list.</small></label>
                                <label>Qualifying Percentage<input v-model.number="levelDraft.percent_to_qualify" type="number" min="0" max="100" step="0.01" required /></label>
                                <label>Verification Video URL (optional)<input v-model.trim="levelDraft.verification_url" type="url" placeholder="Or upload a video below" /></label>\n                                <label>Verification Video File (optional)<input type="file" accept="video/*" @change="verificationFile = $event.target.files[0] || null" /><small>Upload a video instead of using a link (max 100 MB).</small></label>
                                <label>Thumbnail Image URL (optional)<input v-model.trim="levelDraft.thumbnail_url" type="url" placeholder="Or upload an image below" /></label>
                                <label>Thumbnail Image File (optional)<input type="file" accept="image/*" @change="thumbnailFile = $event.target.files[0] || null" /><small>Upload a custom level thumbnail (max 10 MB). This overrides the video thumbnail.</small></label>
                                <label>Level Length<input v-model.trim="levelDraft.level_length" maxlength="50" placeholder="2m:45s" /></label>
                                <label>Object Count<input v-model.trim="levelDraft.object_count" maxlength="30" placeholder="189605" /></label>
                                <label>In-Game Difficulty<input v-model.trim="levelDraft.difficulty" maxlength="80" placeholder="Extreme Demon" /></label>
                                <label>Created In<input v-model.trim="levelDraft.version" maxlength="30" placeholder="2.2" /></label>
                                <label>Newgrounds Song<input v-model.trim="levelDraft.song" maxlength="180" /></label>
                                <label class="admin-span-all">Level Quote (optional)<input v-model.trim="levelDraft.quote" maxlength="300" /></label>
                                <label>Password<input v-model.trim="levelDraft.password" maxlength="100" /></label>
                            </div>
                            <label class="admin-inline-check"><input v-model="levelDraft.is_legacy" type="checkbox" /> Mark as Legacy</label>
                            <div class="admin-card-actions">
                                <button class="submission-button" type="submit" :disabled="busy || !listImported">{{ editingLevel ? 'Save Level' : 'Add Level' }}</button>
                                <button v-if="editingLevel" class="submission-secondary-button" type="button" @click="cancelLevelEdit">Cancel</button>
                            </div>
                        </form>

                        <div class="admin-table-wrap">
                            <table class="admin-table">
                                <thead><tr><th>Rank</th><th>Level</th><th>ID</th><th>Actions</th></tr></thead>
                                <tbody>
                                    <tr v-for="(level, index) in levels" :key="level.id || level.level_id">
                                        <td>{{ index + 1 }}</td><td>{{ level.name }} <span v-if="level.is_legacy" class="admin-status">LEGACY</span></td><td>{{ level.level_id }}</td>
                                        <td class="admin-row-actions">
                                            <button type="button" @click="editLevel(level)">Edit</button>
                                            <label class="admin-placement-field">Placement
                                                <input type="number" min="1" :max="levels.length" step="1" :value="index + 1" @change="setLevelPlacement(level, $event.target.value)" :disabled="busy" aria-label="Level placement" />
                                            </label>
                                            <button type="button" class="danger" @click="deleteLevel(level)" :disabled="busy" title="Remove this level">Remove</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section v-else-if="activeTab === 'records'" class="admin-section">
                        <div class="admin-section-heading"><div><h2>Completions & Records</h2><p class="form-description">Add records manually, correct a player's progress, or remove invalid records. A record at 100% counts as a completion.</p></div></div>
                        <form class="admin-editor-form" @submit.prevent="saveRecord">
                            <h3>{{ editingRecord ? 'Edit Record' : 'Add Completion / Progress' }}</h3>
                            <div class="admin-form-grid">
                                <label>Player Username<input v-model.trim="recordDraft.username" maxlength="50" required /></label>
                                <label>Level<select v-model="recordDraft.level_id" required><option value="" disabled>Select a level</option><option v-for="level in levels" :key="level.level_id" :value="String(level.level_id)">{{ level.name }}</option></select></label>
                                <label>Progress Percentage<input v-model.number="recordDraft.progress_percent" type="number" min="0" max="100" step="0.01" required /></label>
                                <label>Refresh Rate (Hz)<input v-model.number="recordDraft.refresh_rate_hz" type="number" min="1" max="1000" required /></label>
                                <label class="admin-span-all">Video Proof URL (optional)<input v-model.trim="recordDraft.video_url" type="url" placeholder="Or upload an evidence video below" /></label>\n                                <label class="admin-span-all">Evidence Video File (optional)<input type="file" accept="video/*" @change="recordFile = $event.target.files[0] || null" /><small>Upload a video file instead of a link (max 100 MB).</small></label>
                            </div>
                            <label class="admin-inline-check"><input v-model="recordDraft.mobile" type="checkbox" /> Played on mobile</label>
                            <div class="admin-card-actions">
                                <button class="submission-button" type="submit" :disabled="busy">{{ editingRecord ? 'Save Record' : 'Add Record' }}</button>
                                <button v-if="editingRecord" class="submission-secondary-button" type="button" @click="cancelRecordEdit">Cancel</button>
                            </div>
                        </form>
                        <div class="admin-table-wrap">
                            <table class="admin-table">
                                <thead><tr><th>Player</th><th>Level</th><th>Progress</th><th>Hz</th><th>Source</th><th>Actions</th></tr></thead>
                                <tbody>
                                    <tr v-for="record in records" :key="record.source + record.id">
                                        <td>{{ record.username }}</td><td>{{ record.level_name }}</td><td>{{ record.progress_percent }}%</td><td>{{ record.refresh_rate_hz }}</td><td>{{ record.source === 'approved_submission' ? 'Approved submission' : 'Staff entry' }}</td>
                                        <td class="admin-row-actions"><button type="button" @click="editRecord(record)">Edit</button><button type="button" class="danger" @click="deleteRecord(record)" :disabled="busy">Delete</button></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p v-if="!records.length" class="admin-empty">No managed or approved records were found.</p>
                    </section>

                    <section v-else-if="activeTab === 'site'" class="admin-section">
                        <h2>Site Content & Submission Requirements</h2>
                        <p class="form-description">Changes here appear on the public list page. Keep one item per line.</p>
                        <form class="admin-editor-form" @submit.prevent="saveSiteSettings">
                            <label>List Editors <span class="admin-help">Format each line as: role | name | profile URL</span>
                                <textarea v-model="editorsText" rows="7" placeholder="owner | Zeriyn | https://..."></textarea>
                            </label>
                            <label>Record Submission Requirements <span class="admin-help">One requirement per line.</span>
                                <textarea v-model="requirementsText" rows="12" placeholder="Include the full completion..."></textarea>
                            </label>
                            <label>Discord Invite URL
                                <input v-model.trim="discordUrl" type="url" maxlength="500" placeholder="https://discord.gg/your-invite" />
                            </label>
                            <button class="submission-button" type="submit" :disabled="busy">Save Public Site Content</button>
                        </form>
                    </section>

                    <section v-else-if="activeTab === 'bans'" class="admin-section">
                        <h2>Account Bans</h2>
                        <p class="form-description">Banned accounts cannot submit records or levels, and their submitted completions are hidden from the public list. Staff can lift a ban at any time.</p>
                        <form class="admin-editor-form" @submit.prevent="banAccount">
                            <div class="admin-form-grid">
                                <label>Member account
                                    <select v-model="selectedBanUserId" required>
                                        <option value="" disabled>Select a member</option>
                                        <option v-for="member in accountMembers" :key="member.user_id" :value="member.user_id">{{ member.display_name || member.gd_username || member.email }} — {{ member.email }}</option>
                                    </select>
                                </label>
                                <label>Reason<input v-model.trim="banAccountReason" maxlength="500" placeholder="Reason for the ban" /></label>
                            </div>
                            <button class="submission-button" type="submit" :disabled="busy || !selectedBanUserId">Ban Account</button>
                        </form>
                        <div class="admin-table-wrap">
                            <table class="admin-table"><thead><tr><th>Member</th><th>Email</th><th>Reason</th><th>Date</th><th>Action</th></tr></thead>
                                <tbody><tr v-for="ban in accountBans" :key="ban.user_id"><td>{{ ban.display_name || ban.gd_username || 'Member' }}</td><td>{{ ban.email }}</td><td>{{ ban.reason || 'Not specified' }}</td><td>{{ formatDate(ban.created_at) }}</td><td><button type="button" @click="unbanAccount(ban)" :disabled="busy">Lift Ban</button></td></tr></tbody>
                            </table>
                        </div>
                        <p v-if="!accountBans.length" class="admin-empty">There are no banned accounts.</p>

                        <h2 style="margin-top:2rem">Geometry Dash Username Bans</h2>
                        <p class="form-description">These legacy username bans also block submissions made under the specified Geometry Dash username.</p>
                        <form class="admin-editor-form" @submit.prevent="banUser">
                            <div class="admin-form-grid">
                                <label>Geometry Dash Username<input v-model.trim="banDraft.username" maxlength="50" required /></label>
                                <label>Reason<input v-model.trim="banDraft.reason" maxlength="500" placeholder="Reason for the ban" /></label>
                            </div>
                            <button class="submission-button" type="submit" :disabled="busy">Ban Username</button>
                        </form>
                        <div class="admin-table-wrap">
                            <table class="admin-table">
                                <thead><tr><th>Username</th><th>Reason</th><th>Date</th><th>Action</th></tr></thead>
                                <tbody>
                                    <tr v-for="ban in bans" :key="ban.id"><td>{{ ban.username }}</td><td>{{ ban.reason || 'Not specified' }}</td><td>{{ formatDate(ban.created_at) }}</td><td><button type="button" class="danger" @click="unbanUser(ban)" :disabled="busy">Unban</button></td></tr>
                                </tbody>
                            </table>
                        </div>
                        <p v-if="!bans.length" class="admin-empty">There are no banned usernames.</p>
                    </section>

                    <section v-else-if="activeTab === 'audit'" class="admin-section">
                        <div class="admin-section-heading">
                            <div><h2>Staff Activity Log</h2><p class="form-description">Private owner-only history of changes made by staff across ZCL data, including additions, edits, and deletions.</p></div>
                            <button class="submission-secondary-button" type="button" @click="loadAuditLogs" :disabled="busy">Refresh Log</button>
                        </div>
                        <p v-if="!auditLogs.length" class="admin-empty">No staff changes have been recorded yet. New changes will appear here after the audit migration is installed.</p>
                        <div class="admin-table-wrap" v-else>
                            <table class="admin-table">
                                <thead><tr><th>Date</th><th>Staff Member</th><th>Action</th><th>Area</th><th>Details</th></tr></thead>
                                <tbody>
                                    <tr v-for="entry in auditLogs" :key="entry.id">
                                        <td>{{ formatDate(entry.created_at) }}</td>
                                        <td>{{ entry.actor_email || entry.actor_id || 'Unknown staff' }}</td>
                                        <td>{{ entry.operation }}</td>
                                        <td>{{ entry.table_name }}</td>
                                        <td>
                                            <details>
                                                <summary>View change</summary>
                                                <pre class="admin-audit-json">{{ formatAuditData(entry) }}</pre>
                                            </details>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section v-else-if="activeTab === 'only-me'" class="admin-section">
                        <h2>ONLY ME — Staff Management</h2>
                        <p class="form-description">Only the site owner can access this area. Promote registered members to moderators or remove their staff access.</p>
                        <h3 style="margin-top:1.5rem">Permanently Delete Member Account</h3>
                        <p class="form-description">This permanently deletes the member's sign-in account, profile, submissions, notifications, reviews, uploaded evidence, and managed completion records. This cannot be undone. Owner access is required.</p>
                        <div class="admin-table-wrap">
                            <table class="admin-table"><thead><tr><th>Member</th><th>Email</th><th>GD Username</th><th>Action</th></tr></thead>
                                <tbody><tr v-for="member in filteredStaffMembers" :key="'delete-'+member.user_id">
                                    <td>{{ member.display_name || 'Unnamed member' }}</td><td>{{ member.email }}</td><td>{{ member.gd_username || 'Not set' }}</td>
                                    <td><button v-if="!member.is_owner" type="button" class="danger" @click="deleteMemberAccount(member)" :disabled="busy">Permanently Delete</button><span v-else>Protected owner</span></td>
                                </tr></tbody>
                            </table>
                        </div>
                        <div class="admin-editor-form">
                            <label>Search members
                                <input v-model.trim="staffSearch" type="search" placeholder="Search by email, display name, or Geometry Dash username" />
                            </label>
                        </div>
                        <div class="admin-table-wrap">
                            <table class="admin-table">
                                <thead><tr><th>Member</th><th>Email</th><th>Geometry Dash Username</th><th>Access</th><th>Action</th></tr></thead>
                                <tbody>
                                    <tr v-for="member in filteredStaffMembers" :key="member.user_id">
                                        <td>{{ member.display_name || 'Unnamed member' }}</td>
                                        <td>{{ member.email }}</td>
                                        <td>{{ member.gd_username || 'Not set' }}</td>
                                        <td>{{ member.is_owner ? 'Owner' : (member.is_staff ? 'Moderator' : 'Member') }}</td>
                                        <td class="admin-row-actions">
                                            <button v-if="!member.is_owner && !member.is_staff" type="button" @click="setStaffRole(member, true)" :disabled="busy">Make Moderator</button>
                                            <button v-else-if="!member.is_owner" type="button" class="danger" @click="setStaffRole(member, false)" :disabled="busy">Remove Staff</button>
                                            <span v-else>Protected</span>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p v-if="!filteredStaffMembers.length" class="admin-empty">No matching members found.</p>
                    </section>
                </section>
            </section>
        </main>
    `,

    computed: {
        filteredStaffMembers() {
            const query = this.staffSearch.trim().toLowerCase();
            if (!query) return this.staffMembers;
            return this.staffMembers.filter((member) =>
                [member.email, member.display_name, member.gd_username].some((value) => String(value || '').toLowerCase().includes(query))
            );
        },
        tabs() {
            return [
                { id: 'submissions', label: 'Submissions' },
                { id: 'list', label: 'List Editor' },
                { id: 'records', label: 'Completions' },
                { id: 'site', label: 'Site Settings' },
                { id: 'bans', label: 'Bans' },
                ...(this.isOwner ? [{ id: 'audit', label: 'Staff Activity' }, { id: 'only-me', label: 'ONLY ME' }] : []),
            ];
        },
    },

    async mounted() {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error) throw error;
            this.session = data.session;
            if (this.session) await this.loadDashboard();
        } catch (error) {
            this.setMessage(error.message || 'Could not load your session.', true);
        } finally {
            this.loading = false;
        }
    },

    methods: {
        async openTab(tabId) {
            this.activeTab = tabId;
            if (tabId === 'audit' && this.isOwner) await this.loadAuditLogs();
        },

        async loadAuditLogs() {
            if (!this.isOwner) return;
            this.busy = true;
            try {
                const { data, error } = await supabase.from('zcl_staff_audit_log')
                    .select('*').order('created_at', { ascending: false }).limit(500);
                if (error) throw error;
                this.auditLogs = data || [];
            } catch (error) {
                this.setMessage('Could not load staff activity. Run supabase/staff-audit-log.sql in Supabase. Details: ' + error.message, true);
            } finally {
                this.busy = false;
            }
        },

        formatAuditData(entry) {
            return JSON.stringify({ before: entry.old_data, after: entry.new_data }, null, 2);
        },

        setMessage(message, isError = false) {
            this.message = message;
            this.isError = isError;
        },

        formatDate(value) {
            return value ? new Date(value).toLocaleString() : 'Unknown';
        },

        async login() {
            this.busy = true;
            this.setMessage('');
            try {
                const { data, error } = await supabase.auth.signInWithPassword({ email: this.email, password: this.password });
                if (error) throw error;
                this.session = data.session;
                this.password = '';
                await this.loadDashboard();
            } catch (error) {
                this.setMessage(error.message || 'Could not sign in.', true);
            } finally {
                this.busy = false;
            }
        },

        async loadDashboard() {
            const { data, error } = await supabase.rpc('is_zcl_admin');
            if (error) throw error;
            this.isAdmin = data === true;
            const ownerResult = await supabase.rpc('zcl_is_site_owner');
            if (ownerResult.error) throw ownerResult.error;
            this.isOwner = ownerResult.data === true;
            if (!this.isAdmin) {
                this.setMessage('This account does not have ZCL staff permissions.', true);
                return;
            }
            await this.refresh();
            await this.loadAccountMembers();
            if (this.isOwner) await this.loadStaffMembers();
        },

        async loadAccountMembers() {
            const { data, error } = await supabase.rpc('zcl_staff_list_members');
            if (error) throw error;
            this.accountMembers = Array.isArray(data) ? data : [];
            const { data: bans, error: banError } = await supabase.rpc('zcl_staff_list_account_bans');
            if (banError) throw banError;
            this.accountBans = Array.isArray(bans) ? bans : [];
        },

        async banAccount() {
            if (!this.selectedBanUserId) return;
            this.busy = true;
            try {
                const { error } = await supabase.rpc('zcl_staff_set_account_ban', {
                    p_user_id: this.selectedBanUserId, p_banned: true, p_reason: this.banAccountReason.trim(),
                });
                if (error) throw error;
                this.selectedBanUserId = '';
                this.banAccountReason = '';
                await this.loadAccountMembers();
                this.setMessage('Account banned from ZCL. The ban can be lifted here.');
            } catch (error) {
                this.setMessage(error.message || 'Could not ban this account.', true);
            } finally { this.busy = false; }
        },

        async unbanAccount(ban) {
            if (!window.confirm('Lift the ZCL account ban for ' + (ban.email || ban.display_name) + '?')) return;
            this.busy = true;
            try {
                const { error } = await supabase.rpc('zcl_staff_set_account_ban', {
                    p_user_id: ban.user_id, p_banned: false, p_reason: '',
                });
                if (error) throw error;
                await this.loadAccountMembers();
                this.setMessage('Account ban lifted.');
            } catch (error) {
                this.setMessage(error.message || 'Could not lift this account ban.', true);
            } finally { this.busy = false; }
        },

        async loadStaffMembers() {
            if (!this.isOwner) return;
            const { data, error } = await supabase.rpc('zcl_owner_list_members');
            if (error) throw error;
            this.staffMembers = Array.isArray(data) ? data : [];
        },

        async deleteMemberAccount(member) {
            if (!this.isOwner || member.is_owner) return;
            const confirmation = window.prompt('This permanently deletes ' + member.email + ' and their ZCL data. Type DELETE to confirm.');
            if (confirmation !== 'DELETE') return;
            this.busy = true;
            try {
                await deleteMemberStorageFiles(member.user_id);
                const { error } = await supabase.rpc('zcl_owner_delete_member', { p_user_id: member.user_id });
                if (error) throw error;
                await this.loadStaffMembers();
                await this.loadAccountMembers();
                await this.loadManagement();
                this.setMessage('Member account and associated ZCL data permanently deleted.');
            } catch (error) {
                this.setMessage(error.message || 'Could not delete this account.', true);
            } finally { this.busy = false; }
        },

        async setStaffRole(member, makeStaff) {
            if (!this.isOwner || member.is_owner) return;
            const action = makeStaff ? 'promote ' : 'remove staff access from ';
            if (!window.confirm('Are you sure you want to ' + action + member.email + '?')) return;
            this.busy = true;
            try {
                const { error } = await supabase.rpc('zcl_owner_set_staff', {
                    p_user_id: member.user_id,
                    p_make_staff: makeStaff,
                });
                if (error) throw error;
                await this.loadStaffMembers();
                this.setMessage(makeStaff ? 'Member promoted to moderator.' : 'Staff access removed.');
            } catch (error) {
                this.setMessage(error.message || 'Could not update staff permissions.', true);
            } finally {
                this.busy = false;
            }
        },

        async refresh() {
            this.busy = true;
            this.setMessage('');
            try {
                const [recordsResult, levelsResult, reviewsResult] = await Promise.all([
                    supabase.from('record_submissions').select('*').eq('status', 'pending').order('submitted_at', { ascending: false }),
                    supabase.from('level_submissions').select('*').eq('status', 'pending').order('submitted_at', { ascending: false }),
                    supabase.from('zcl_level_reviews').select('*'),
                ]);
                if (recordsResult.error) throw recordsResult.error;
                if (levelsResult.error) throw levelsResult.error;
                if (reviewsResult.error) throw reviewsResult.error;
                this.levelReviews = reviewsResult.data || [];
                const signFootage = async (item) => {
                    if (!item.raw_footage_path) return item;
                    const { data, error } = await supabase.storage.from('zcl-private-evidence').createSignedUrl(item.raw_footage_path, 3600);
                    return { ...item, raw_footage_url: error ? '' : data.signedUrl };
                };
                const [signedRecords, signedLevels] = await Promise.all([
                    Promise.all((recordsResult.data || []).map(signFootage)),
                    Promise.all((levelsResult.data || []).map(signFootage)),
                ]);
                const { data: authData } = await supabase.auth.getUser();
                this.pendingRecords = signedRecords;
                this.pendingLevels = signedLevels.map((item) => {
                    const ownVote = this.levelReviews.find((vote) => vote.submission_id === item.id && vote.reviewer_id === authData.user?.id);
                    return { ...item, my_review: ownVote || null, approval_placement: ownVote?.placement || item.requested_placement || Math.max(1, this.levels.length + 1) };
                });
                await this.loadManagement();
            } catch (error) {
                this.setMessage(error.message || 'Could not refresh the dashboard.', true);
            } finally {
                this.busy = false;
            }
        },

        async loadManagement() {
            const [levelsResult, managedRecordsResult, approvedRecordsResult, approvedLevelsResult, bansResult, listStateResult, settings] = await Promise.all([
                supabase.from('zcl_list_entries').select('*').order('rank', { ascending: true }),
                supabase.from('zcl_records').select('*').order('created_at', { ascending: false }),
                supabase.from('record_submissions').select('*').eq('status', 'approved').order('submitted_at', { ascending: false }),
                supabase.from('level_submissions').select('*').eq('status', 'approved').order('submitted_at', { ascending: true }),
                supabase.from('zcl_bans').select('*').order('created_at', { ascending: false }),
                supabase.from('zcl_site_settings').select('list_initialized, list_sync_v2_done').eq('id', true).maybeSingle(),
                fetchSiteSettings(),
            ]);
            for (const result of [levelsResult, managedRecordsResult, approvedRecordsResult, approvedLevelsResult, bansResult, listStateResult]) {
                if (result.error) throw new Error('Staff-management database setup is incomplete. Run the latest list/profile fix migration in your Supabase SQL Editor. Details: ' + result.error.message);
            }

            this.listImported = listStateResult.data?.list_initialized === true;
            const approvedLevels = (approvedLevelsResult.data || []).filter((item) => item.removed_from_list !== true);

            if (this.listImported) {
                let managedLevels = levelsResult.data || [];
                const seenIds = new Set(managedLevels.map((level) => String(level.level_id)));
                const seenNames = new Set(managedLevels.map((level) => String(level.name || '').trim().toLowerCase()));
                const additions = [];

                // Repair old partial imports exactly once. After this migration flag is
                // set, deleted bundled levels will not be silently re-created.
                if (listStateResult.data?.list_sync_v2_done !== true) {
                    const bundled = await fetchStaticList();
                    for (const [level] of (bundled || [])) {
                        if (!level) continue;
                        const id = String(level.id || '');
                        const name = String(level.name || '').trim().toLowerCase();
                        if (!id || !name || seenIds.has(id) || seenNames.has(name)) continue;
                        additions.push({
                            level_id: id,
                            name: level.name,
                            author: level.author || '',
                            creators: Array.isArray(level.creators) ? level.creators : [],
                            verifier: level.verifier || '',
                            verification_url: level.verification || '',
                            showcase_url: level.showcase || null,
                            percent_to_qualify: Number(level.percentToQualify || 100),
                            password: level.password || '',
                            is_legacy: false,
                        });
                        seenIds.add(id);
                        seenNames.add(name);
                    }
                }

                // Any approved level not yet transferred to the editable list is
                // appended automatically (unless staff deliberately removed it).
                for (const item of approvedLevels) {
                    const id = String(item.level_id || '');
                    const name = String(item.level_name || '').trim().toLowerCase();
                    if (!id || !name || seenIds.has(id) || seenNames.has(name)) continue;
                    additions.push({
                        level_id: id,
                        name: item.level_name,
                        author: item.author || '',
                        creators: Array.isArray(item.creators) ? item.creators : String(item.creators || '').split(',').map((value) => value.trim()).filter(Boolean),
                        verifier: item.verifier || '',
                        verification_url: item.verification_url || '',
                        showcase_url: null,
                        percent_to_qualify: Number(item.percent_to_qualify || 100),
                        password: item.password || '',
                        is_legacy: false,
                    });
                    seenIds.add(id);
                    seenNames.add(name);
                }

                if (additions.length) {
                    const nextRank = Math.max(0, ...managedLevels.map((level) => Number(level.rank || 0)));
                    const inserted = await supabase.from('zcl_list_entries').insert(
                        additions.map((level, index) => ({ ...level, rank: nextRank + index + 1 }))
                    );
                    if (inserted.error) throw new Error('Could not sync levels into the editable list: ' + inserted.error.message);
                    const refreshed = await supabase.from('zcl_list_entries').select('*').order('rank', { ascending: true });
                    if (refreshed.error) throw refreshed.error;
                    managedLevels = refreshed.data || [];
                }

                if (listStateResult.data?.list_sync_v2_done !== true) {
                    const state = await supabase.from('zcl_site_settings').upsert({
                        id: true,
                        list_initialized: true,
                        list_sync_v2_done: true,
                        updated_at: new Date().toISOString(),
                    });
                    if (state.error) throw state.error;
                }
                this.levels = managedLevels;
            } else {
                const bundled = await fetchStaticList();
                const displayLevels = (bundled || []).filter(([level]) => level).map(([level], index) => ({
                    id: null, rank: index + 1, level_id: String(level.id), name: level.name,
                    author: level.author || '', creators: level.creators || [], verifier: level.verifier || '',
                    verification_url: level.verification || '', showcase_url: level.showcase || '',
                    percent_to_qualify: Number(level.percentToQualify || 100), password: level.password || '',
                    is_legacy: false,
                }));
                const seenIds = new Set(displayLevels.map((level) => String(level.level_id)));
                const seenNames = new Set(displayLevels.map((level) => String(level.name).trim().toLowerCase()));
                for (const item of approvedLevels) {
                    const id = String(item.level_id || '');
                    const name = String(item.level_name || '').trim().toLowerCase();
                    if (!id || !name || seenIds.has(id) || seenNames.has(name)) continue;
                    displayLevels.push({
                        id: null, rank: displayLevels.length + 1, level_id: id, name: item.level_name,
                        author: item.author || '',
                        creators: Array.isArray(item.creators) ? item.creators : String(item.creators || '').split(',').map((value) => value.trim()).filter(Boolean),
                        verifier: item.verifier || '',
                        verification_url: item.verification_url || '',
                        showcase_url: '',
                        percent_to_qualify: Number(item.percent_to_qualify || 100),
                        password: item.password || '',
                        is_legacy: false,
                    });
                    seenIds.add(id);
                    seenNames.add(name);
                }
                this.levels = displayLevels;
            }
            if (!this.editingLevel) this.levelDraft.rank = this.levels.length + 1;

            // Bring bundled/template completions into the managed records table.
            // Older imports only copied these when the list database was completely empty,
            // so existing lists could be missing their original completions in Staff.
            let managedRecordRows = managedRecordsResult.data || [];
            const bundledForRecords = await fetchStaticList();
            const recordKey = (record) => [
                String(record.username || record.user || '').trim().toLowerCase(),
                String(record.level_name || '').trim().toLowerCase(),
                Number(record.progress_percent ?? record.percent ?? 0),
                String(record.video_url || record.link || '').trim(),
            ].join('|');
            const knownRecordKeys = new Set([
                ...managedRecordRows,
                ...(approvedRecordsResult.data || []),
            ].map(recordKey));
            // Import bundled sample records only during the one-time list migration.
            // Do not recreate deleted sample records on every Staff refresh.
            if (listStateResult.data?.list_sync_v2_done !== true) {
                const missingBundledRecords = (bundledForRecords || [])
                    .filter(([level]) => level)
                    .flatMap(([level]) => (level.records || []).map((record) => ({
                        level_id: String(level.id),
                        level_name: level.name,
                        username: String(record.user || '').trim(),
                        progress_percent: Number(record.percent),
                        video_url: String(record.link || ''),
                        refresh_rate_hz: Number(record.hz || 60),
                        mobile: Boolean(record.mobile),
                    })))
                    .filter((record) => {
                        const key = recordKey(record);
                        if (!record.username || !record.video_url || knownRecordKeys.has(key)) return false;
                        knownRecordKeys.add(key);
                        return true;
                    });
    
                if (missingBundledRecords.length) {
                    const inserted = await supabase.from('zcl_records').insert(missingBundledRecords).select('*');
                    if (inserted.error) {
                        throw new Error('Could not sync the original list completions into Staff: ' + inserted.error.message);
                    }
                    managedRecordRows = [...managedRecordRows, ...(inserted.data || [])];
                }
    
    
            }

            const managed = managedRecordRows.map((record) => ({ ...record, source: 'staff_record' }));
            const approved = (approvedRecordsResult.data || []).map((record) => ({
                ...record,
                source: 'approved_submission',
                progress_percent: record.progress_percent,
                level_id: this.levels.find((level) => String(level.name).toLowerCase() === String(record.level_name).toLowerCase())?.level_id || '',
            }));
            this.records = [...managed, ...approved].sort((a, b) =>
                new Date(b.created_at || b.submitted_at || 0) - new Date(a.created_at || a.submitted_at || 0)
            );
            this.bans = bansResult.data || [];
            await this.loadAccountMembers();
            this.editorsText = (settings.editors || []).map((editor) =>
                [editor.role || 'helper', editor.name || '', editor.link || ''].join(' | ')
            ).join('\n');
            this.requirementsText = (settings.requirements || []).join('\n');
            this.discordUrl = settings.discord_url || '';
        },

        async importCurrentList() {
            this.busy = true;
            this.setMessage('');
            try {
                const [existingResult, staticEntries, approvedLevelsResult] = await Promise.all([
                    supabase.from('zcl_list_entries').select('*').order('rank', { ascending: true }),
                    fetchStaticList(),
                    supabase.from('level_submissions').select('*').eq('status', 'approved').order('submitted_at', { ascending: true }),
                ]);
                if (existingResult.error) throw existingResult.error;
                if (approvedLevelsResult.error) throw approvedLevelsResult.error;

                const existingRows = existingResult.data || [];
                const knownIds = new Set(existingRows.map((level) => String(level.level_id)));
                const knownNames = new Set(existingRows.map((level) => String(level.name || '').trim().toLowerCase()));
                const additions = [];

                for (const [level] of (staticEntries || [])) {
                    if (!level) continue;
                    const id = String(level.id || '');
                    const name = String(level.name || '').trim().toLowerCase();
                    if (!id || !name || knownIds.has(id) || knownNames.has(name)) continue;
                    additions.push({
                        level_id: id,
                        name: level.name,
                        author: level.author || '',
                        creators: Array.isArray(level.creators) ? level.creators : [],
                        verifier: level.verifier || '',
                        verification_url: level.verification || '',
                        showcase_url: level.showcase || null,
                        percent_to_qualify: Number(level.percentToQualify || 100),
                        password: level.password || '',
                        is_legacy: false,
                    });
                    knownIds.add(id);
                    knownNames.add(name);
                }

                for (const item of (approvedLevelsResult.data || []).filter((entry) => entry.removed_from_list !== true)) {
                    const id = String(item.level_id || '');
                    const name = String(item.level_name || '').trim().toLowerCase();
                    if (!id || !name || knownIds.has(id) || knownNames.has(name)) continue;
                    additions.push({
                        level_id: id,
                        name: item.level_name,
                        author: item.author || '',
                        creators: Array.isArray(item.creators) ? item.creators : String(item.creators || '').split(',').map((value) => value.trim()).filter(Boolean),
                        verifier: item.verifier || '',
                        verification_url: item.verification_url || '',
                        showcase_url: null,
                        percent_to_qualify: Number(item.percent_to_qualify || 100),
                        password: item.password || '',
                        is_legacy: false,
                    });
                    knownIds.add(id);
                    knownNames.add(name);
                }

                const nextRank = Math.max(0, ...existingRows.map((level) => Number(level.rank || 0)));
                if (additions.length) {
                    const inserted = await supabase.from('zcl_list_entries').insert(
                        additions.map((level, index) => ({ ...level, rank: nextRank + index + 1 }))
                    );
                    if (inserted.error) throw inserted.error;
                }

                // Only import bundled records on a truly empty database list.
                if (existingRows.length === 0) {
                    const recordRows = (staticEntries || []).filter(([level]) => level).flatMap(([level]) => (level.records || []).map((record) => ({
                        level_id: String(level.id),
                        level_name: level.name,
                        username: record.user,
                        progress_percent: Number(record.percent),
                        video_url: record.link,
                        refresh_rate_hz: Number(record.hz || 60),
                        mobile: Boolean(record.mobile),
                    })));
                    if (recordRows.length) {
                        const recordsInsert = await supabase.from('zcl_records').insert(recordRows);
                        if (recordsInsert.error) throw recordsInsert.error;
                    }
                }

                const initialized = await supabase.from('zcl_site_settings').upsert({
                    id: true,
                    list_initialized: true,
                    list_sync_v2_done: true,
                    updated_at: new Date().toISOString(),
                });
                if (initialized.error) throw initialized.error;

                await this.loadManagement();
                this.setMessage(
                    additions.length
                        ? 'List synchronized. Bundled levels and previously approved levels are now editable.'
                        : 'List synchronization complete. All existing levels were kept.'
                );
                return true;
            } catch (error) {
                this.setMessage(error.message || 'Could not synchronize the current list.', true);
                return false;
            } finally {
                this.busy = false;
            }
        },

        editLevel(level) {
            this.editingLevel = true;
            this.levelDraft = {
                ...level,
                creators: Array.isArray(level.creators) ? level.creators.join(', ') : String(level.creators || ''),
            };
            this.activeTab = 'list';
        },

        cancelLevelEdit() {
            this.editingLevel = false;
            this.verificationFile = null;
            this.thumbnailFile = null;
            this.levelDraft = { ...emptyLevel(), rank: this.levels.length + 1 };
        },

        async saveLevel() {
            if (!this.listImported) {
                this.setMessage('Import the current list before editing it.', true);
                return;
            }
            this.busy = true;
            try {
                if (!this.levelDraft.verification_url.trim() && !this.verificationFile) throw new Error('Add a verification video link or upload a video file.');
                let verificationUrl = this.levelDraft.verification_url.trim();
                if (this.verificationFile) verificationUrl = await uploadZclFile(this.verificationFile, 'staff/verifications/' + this.session.user.id);
                let thumbnailUrl = String(this.levelDraft.thumbnail_url || '').trim();
                if (this.thumbnailFile) {
                    if (!this.thumbnailFile.type.startsWith('image/')) throw new Error('Choose an image file for the level thumbnail.');
                    if (this.thumbnailFile.size > 10 * 1024 * 1024) throw new Error('Level thumbnails must be 10 MB or smaller.');
                    thumbnailUrl = await uploadZclFile(this.thumbnailFile, 'staff/thumbnails/' + this.session.user.id);
                }
                const payload = {
                    name: this.levelDraft.name,
                    level_id: String(this.levelDraft.level_id),
                    author: this.levelDraft.author || '',
                    creators: this.levelDraft.creators.split(',').map((name) => name.trim()).filter(Boolean),
                    verifier: this.levelDraft.verifier || '',
                    verification_url: verificationUrl,
                    thumbnail_url: thumbnailUrl,
                    quote: this.levelDraft.quote || '',
                    level_length: this.levelDraft.level_length || '',
                    object_count: this.levelDraft.object_count || '',
                    difficulty: this.levelDraft.difficulty || '',
                    version: this.levelDraft.version || '',
                    song: this.levelDraft.song || '',
                    percent_to_qualify: Number(this.levelDraft.percent_to_qualify),
                    password: this.levelDraft.password || '',
                    is_legacy: Boolean(this.levelDraft.is_legacy),
                };
                let result;
                if (this.editingLevel && this.levelDraft.id) {
                    const oldLevel = this.levels.find((level) => level.id === this.levelDraft.id);
                    result = await supabase.from('zcl_list_entries').update(payload).eq('id', this.levelDraft.id);
                    if (!result.error && oldLevel) {
                        const recordsUpdate = await supabase.from('zcl_records')
                            .update({ level_id: payload.level_id, level_name: payload.name })
                            .eq('level_id', String(oldLevel.level_id));
                        if (recordsUpdate.error) throw recordsUpdate.error;
                        const submittedRecordsUpdate = await supabase.from('record_submissions')
                            .update({ level_name: payload.name })
                            .eq('level_name', oldLevel.name);
                        if (submittedRecordsUpdate.error) throw submittedRecordsUpdate.error;
                    }
                } else {
                    const placement = Number(this.levelDraft.rank);
                    if (!Number.isInteger(placement) || placement < 1) {
                        throw new Error('Placement must be a whole number of 1 or higher.');
                    }
                    const targetRank = Math.min(placement, this.levels.length + 1);
                    const { data: rowsToShift, error: shiftFetchError } = await supabase
                        .from('zcl_list_entries').select('id, rank').gte('rank', targetRank).order('rank', { ascending: false });
                    if (shiftFetchError) throw shiftFetchError;
                    for (const row of (rowsToShift || [])) {
                        const shifted = await supabase.from('zcl_list_entries')
                            .update({ rank: Number(row.rank) + 1 }).eq('id', row.id);
                        if (shifted.error) throw shifted.error;
                    }
                    result = await supabase.from('zcl_list_entries').insert({ ...payload, rank: targetRank });
                }
                if (result.error) throw result.error;
                const wasEditing = this.editingLevel;
                this.cancelLevelEdit();
                await this.loadManagement();
                this.setMessage(wasEditing ? 'Level updated.' : 'Level added.');
            } catch (error) {
                this.setMessage(error.message || 'Could not save this level.', true);
            } finally {
                this.busy = false;
            }
        },

        async setLevelPlacement(level, requestedPlacement) {
            const placement = Number(requestedPlacement);
            if (!Number.isInteger(placement) || placement < 1 || placement > this.levels.length) {
                this.setMessage('Enter a placement between 1 and ' + this.levels.length + '.', true);
                return;
            }
            const currentIndex = this.levels.findIndex((item) => item.id === level.id);
            if (currentIndex < 0 || currentIndex === placement - 1) return;
            this.busy = true;
            try {
                const reordered = [...this.levels];
                const [moved] = reordered.splice(currentIndex, 1);
                reordered.splice(placement - 1, 0, moved);
                for (let i = 0; i < reordered.length; i++) {
                    const { error } = await supabase.from('zcl_list_entries').update({ rank: i + 1 }).eq('id', reordered[i].id);
                    if (error) throw error;
                }
                await this.loadManagement();
                this.setMessage('List order updated.');
            } catch (error) {
                this.setMessage(error.message || 'Could not update this placement.', true);
                await this.loadManagement();
            } finally {
                this.busy = false;
            }
        },

        async deleteLevel(level) {
            if (!window.confirm('Remove ' + level.name + ' from the public list? Its record history will remain in the records table.')) return;
            this.busy = true;
            this.setMessage('');
            try {
                let target = level;

                // Seed/repair the editable list before deleting a bundled entry.
                if (!this.listImported || !target.id) {
                    this.busy = false;
                    const imported = await this.importCurrentList();
                    if (!imported || !this.listImported) {
                        throw new Error('The list could not be synchronized. Check the new list/profile SQL migration in Supabase and try again.');
                    }
                    target = this.levels.find((item) =>
                        String(item.level_id) === String(level.level_id) ||
                        String(item.name || '').trim().toLowerCase() === String(level.name || '').trim().toLowerCase()
                    );
                    this.busy = true;
                    if (!target?.id) throw new Error('The level was not found after synchronizing the list.');
                }

                const { data, error } = await supabase.rpc('zcl_staff_delete_level', {
                    p_level_entry_id: target.id,
                });
                if (error) throw error;
                if (data !== true) {
                    throw new Error('The database did not remove a level. Confirm that your account has staff permissions and run the latest list/profile fix SQL migration.');
                }

                if (this.levelDraft.id === target.id) this.cancelLevelEdit();
                await this.loadManagement();
                this.setMessage('Level removed from the public list.');
            } catch (error) {
                this.setMessage(error.message || 'Could not remove the level.', true);
            } finally {
                this.busy = false;
            }
        },

        editRecord(record) {
            this.editingRecord = true;
            this.recordDraft = {
                id: record.id,
                source: record.source,
                username: record.username || '',
                level_id: String(record.level_id || ''),
                level_name: record.level_name || '',
                progress_percent: Number(record.progress_percent || 100),
                video_url: record.video_url || '',
                refresh_rate_hz: Number(record.refresh_rate_hz || 60),
                mobile: Boolean(record.mobile),
            };
            this.activeTab = 'records';
        },

        cancelRecordEdit() {
            this.editingRecord = false;
            this.recordFile = null;
            this.recordDraft = emptyRecord();
        },

        async saveRecord() {
            this.busy = true;
            try {
                const level = this.levels.find((item) => String(item.level_id) === String(this.recordDraft.level_id));
                if (!level) throw new Error('Select a level from the list.');
                if (!String(this.recordDraft.video_url || '').trim() && !this.recordFile) throw new Error('Add a video proof link or upload an evidence video.');
                let proofUrl = String(this.recordDraft.video_url || '').trim();
                if (this.recordFile) proofUrl = await uploadZclFile(this.recordFile, 'staff/records/' + this.session.user.id);
                const common = {
                    username: this.recordDraft.username,
                    progress_percent: Number(this.recordDraft.progress_percent),
                    video_url: proofUrl,
                    refresh_rate_hz: Number(this.recordDraft.refresh_rate_hz),
                };
                let result;
                if (this.editingRecord && this.recordDraft.source === 'approved_submission') {
                    result = await supabase.from('record_submissions').update({
                        ...common, level_name: level.name,
                    }).eq('id', this.recordDraft.id);
                } else if (this.editingRecord) {
                    result = await supabase.from('zcl_records').update({
                        ...common, level_id: String(level.level_id), level_name: level.name, mobile: Boolean(this.recordDraft.mobile),
                    }).eq('id', this.recordDraft.id);
                } else {
                    result = await supabase.from('zcl_records').insert({
                        ...common, level_id: String(level.level_id), level_name: level.name, mobile: Boolean(this.recordDraft.mobile),
                    });
                }
                if (result.error) throw result.error;
                this.cancelRecordEdit();
                await this.loadManagement();
                this.setMessage('Record saved.');
            } catch (error) {
                this.setMessage(error.message || 'Could not save this record.', true);
            } finally {
                this.busy = false;
            }
        },

        async deleteRecord(record) {
            if (!window.confirm('Delete this record for ' + record.username + '?')) return;
            this.busy = true;
            try {
                const table = record.source === 'approved_submission' ? 'record_submissions' : 'zcl_records';
                const { error } = await supabase.from(table).delete().eq('id', record.id);
                if (error) throw error;
                await this.loadManagement();
                this.setMessage('Record deleted.');
            } catch (error) {
                this.setMessage(error.message || 'Could not delete this record.', true);
            } finally {
                this.busy = false;
            }
        },

        async saveSiteSettings() {
            this.busy = true;
            try {
                const editors = this.editorsText.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
                    const [role, name, link] = line.split('|').map((part) => part.trim());
                    if (!name) throw new Error('Each editor line needs a name. Use: role | name | profile URL');
                    return { role: role || 'helper', name, link: link || '' };
                });
                const requirements = this.requirementsText.split('\n').map((line) => line.trim()).filter(Boolean);
                const discordUrl = this.discordUrl.trim();
                if (discordUrl) {
                    let parsed;
                    try { parsed = new URL(discordUrl); } catch { throw new Error('Enter a valid Discord invite URL.'); }
                    if (parsed.protocol !== 'https:' || !['discord.gg', 'www.discord.gg', 'discord.com', 'www.discord.com'].includes(parsed.hostname)) {
                        throw new Error('Use a valid https://discord.gg/ or https://discord.com/ invite link.');
                    }
                }
                const { error } = await supabase.from('zcl_site_settings').upsert({
                    id: true, editors, requirements, discord_url: discordUrl, updated_at: new Date().toISOString(),
                });
                if (error) throw error;
                this.setMessage('Public site content, Discord link, and submission requirements saved.');
            } catch (error) {
                this.setMessage(error.message || 'Could not save site settings.', true);
            } finally {
                this.busy = false;
            }
        },

        async banUser() {
            this.busy = true;
            try {
                const username = this.banDraft.username.trim();
                if (!username) throw new Error('Enter a username to ban.');
                const { error } = await supabase.from('zcl_bans').upsert({
                    username,
                    username_normalized: username.toLowerCase(),
                    reason: this.banDraft.reason.trim(),
                }, { onConflict: 'username_normalized' });
                if (error) throw error;
                this.banDraft = { username: '', reason: '' };
                await this.loadManagement();
                this.setMessage('Username banned from submitting.');
            } catch (error) {
                this.setMessage(error.message || 'Could not ban this username.', true);
            } finally {
                this.busy = false;
            }
        },

        async unbanUser(ban) {
            if (!window.confirm('Remove the submission ban for ' + ban.username + '?')) return;
            this.busy = true;
            try {
                const { error } = await supabase.from('zcl_bans').delete().eq('id', ban.id);
                if (error) throw error;
                await this.loadManagement();
                this.setMessage('Username unbanned.');
            } catch (error) {
                this.setMessage(error.message || 'Could not remove the ban.', true);
            } finally {
                this.busy = false;
            }
        },

        reviewsFor(item) {
            return this.levelReviews.filter((vote) => vote.submission_id === item.id);
        },

        async castLevelReview(item, decision) {
            this.busy = true;
            try {
                const placement = Number(item.approval_placement);
                if (decision === 'approved' && (!Number.isInteger(placement) || placement < 1)) {
                    throw new Error('Enter your whole-number placement opinion before approving.');
                }
                const { data, error } = await supabase.rpc('zcl_cast_level_review', {
                    p_submission_id: item.id,
                    p_decision: decision,
                    p_placement: decision === 'approved' ? placement : null,
                });
                if (error) throw error;
                const result = Array.isArray(data) ? data[0] : data;
                await this.refresh();
                if (result?.status === 'approved') {
                    this.setMessage('All 3 moderators approved. The level was placed at #' + result.average_placement + '.');
                } else if (result?.status === 'rejected') {
                    this.setMessage('The level received fewer than 3 approvals and was rejected.');
                } else {
                    this.setMessage('Your vote was saved. ' + (result?.review_count || 0) + '/3 moderator votes received.');
                }
            } catch (error) {
                this.setMessage(error.message || 'Could not save your moderator vote.', true);
            } finally {
                this.busy = false;
            }
        },

        async review(table, item, status) {
            this.busy = true;
            try {
                const { data, error: userError } = await supabase.auth.getUser();
                if (userError) throw userError;
                if (!data.user) throw new Error('Your session has expired. Please sign in again.');
                const updateFields = {
                    status, reviewed_at: new Date().toISOString(), reviewed_by: data.user.id,
                };
                const { error } = await supabase.from(table).update(updateFields).eq('id', item.id);
                if (error) throw error;


                if (table === 'record_submissions') this.pendingRecords = this.pendingRecords.filter((entry) => entry.id !== item.id);
                else this.pendingLevels = this.pendingLevels.filter((entry) => entry.id !== item.id);
                await this.loadManagement();
                this.setMessage(status === 'approved' ? 'Submission approved.' : 'Submission rejected.');
            } catch (error) {
                this.setMessage(error.message || 'Could not review this submission.', true);
            } finally {
                this.busy = false;
            }
        },

        async logout() {
            await supabase.auth.signOut();
            this.session = null;
            this.isAdmin = false;
            this.isOwner = false;
            this.staffMembers = [];
            this.pendingRecords = [];
            this.pendingLevels = [];
            this.records = [];
            this.levels = [];
            this.setMessage('');
        },
    },
};
