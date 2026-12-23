import { fetchList, fetchSiteSettings } from '../content.js';
import { embed } from '../util.js';
import ModeratorName from '../components/ModeratorName.js';
import LevelAuthors from '../components/List/LevelAuthors.js';

function isDirectVideo(url) {
    if (!url) return false;
    try {
        const path = new URL(url, window.location.href).pathname.toLowerCase();
        return /\\.(mp4|webm|ogg|mov|m4v)$/.test(path);
    } catch { return /\\.(mp4|webm|ogg|mov|m4v)(?:[?#]|$)/i.test(String(url)); }
}

function videoThumbnail(level) {
    if (level?.thumbnail) return level.thumbnail;
    const url = String(level?.showcase || level?.verification || '');
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|watch\?v=|shorts\/))([\w-]{11})/i);
    return match ? 'https://img.youtube.com/vi/' + match[1] + '/hqdefault.jpg' : '';
}

export default {
    components: { ModeratorName, LevelAuthors },
    data: () => ({ level: null, rank: 0, settings: { editors: [] }, loading: true, notFound: false }),
    template: `
        <main class="page-level-detail" v-if="!loading && level">
            <section class="level-detail-card">
                <header class="level-detail-heading">
                    <h1>{{ level.name }}</h1>
                    <router-link v-if="nextLevel" class="level-next" :to="'/level/' + encodeURIComponent(nextLevel.id)" aria-label="Next level">›</router-link>
                </header>
                <div class="level-detail-byline">
                    <LevelAuthors :author="level.author" :creators="level.creators" :verifier="level.verifier" :moderators="settings.editors" />
                </div>
                <p v-if="level.quote" class="level-detail-quote">“{{ level.quote }}”</p>
                <video v-if="directVideo" class="level-detail-video level-detail-file-video" :src="videoSource" controls playsinline preload="metadata">Your browser does not support this video.</video>
                <iframe v-else-if="video" class="level-detail-video" :src="video" title="Level video" frameborder="0" allowfullscreen></iframe>
                <img v-else-if="thumbnail" class="level-detail-video-image" :src="thumbnail" :alt="level.name + ' thumbnail'" />
                <div class="level-detail-stats">
                    <div><strong>Level Password</strong><span>{{ level.password || 'Free Copy' }}</span></div>
                    <div><strong>Level ID</strong><span>{{ level.id || 'Unknown' }}</span></div>
                    <div><strong>Level Length</strong><span>{{ level.length || 'Not provided' }}</span></div>
                    <div><strong>ZCL Placement</strong><span>#{{ rank }}</span></div>
                    <div><strong>Qualifying Percentage</strong><span>{{ level.percentToQualify }}%</span></div>
                </div>
            </section>
            <section class="level-position-history">
                <details>
                    <summary>Position History</summary>
                    <p>Position history will appear here as level placements change.</p>
                </details>
            </section>
            <section class="level-detail-records">
                <h2>Records</h2>
                <p><strong>{{ level.percentToQualify }}%</strong> or better required to qualify</p>
                <table class="records" v-if="level.records?.length">
                    <tbody><tr v-for="record in level.records" :key="record.user + record.percent + record.link">
                        <td class="percent">{{ record.percent }}%</td>
                        <td><a :href="'#/profile/' + encodeURIComponent(record.user)"><ModeratorName :name="record.user" :moderators="settings.editors" /></a></td>
                        <td><a v-if="record.link" :href="record.link" target="_blank" rel="noopener noreferrer">Proof</a></td>
                        <td>{{ record.hz || 60 }}Hz</td>
                    </tr></tbody>
                </table>
                <p v-else>No records yet! Be the first to achieve one!</p>
            </section>
        </main>
        <main v-else-if="loading" class="page-level-detail"><p>Loading level...</p></main>
        <main v-else class="page-level-detail"><h1>Level not found</h1><router-link to="/">Back to the list</router-link></main>
    `,
    computed: {
        videoSource() { return this.level ? String(this.level.showcase || this.level.verification || '') : ''; },
        directVideo() { return isDirectVideo(this.videoSource); },
        video() { return this.videoSource && !this.directVideo ? embed(this.videoSource) : ''; },
        thumbnail() { return videoThumbnail(this.level); },
        nextLevel() {
            const list = this._list || [];
            const next = list[this.rank];
            return next?.[0] || null;
        },
    },
    async mounted() {
        const [list, settings] = await Promise.all([fetchList(), fetchSiteSettings()]);
        this._list = list || [];
        this.settings = settings;
        const target = String(this.$route.params.id || '');
        const index = this._list.findIndex(([level]) => level && (String(level.id) === target || String(level.path) === target));
        if (index >= 0) { this.level = this._list[index][0]; this.rank = index + 1; }
        else this.notFound = true;
        this.loading = false;
    },
};
